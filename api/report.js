import { timingSafeEqual } from 'node:crypto';
import { JWT, OAuth2Client } from 'google-auth-library';
import { readWorkbook, toTree } from '../server/workbook.js';

const folderType = 'application/vnd.google-apps.folder';
const filePattern = /^ibonALLCASE_(\d{4})(0[1-9]|1[0-2])-\d+\.xlsx$/i;
const scope = 'https://www.googleapis.com/auth/drive.readonly';
const demoMonths = ['2026-09','2026-08'];
const demoRows = [
  [['交易障礙','OPENPOINT APP 登入','登入功能','QR CODE 登入異常'],12],
  [['交易障礙','OPENPOINT APP 登入','登入功能','其他'],7],
  [['交易障礙','生活服務','TPASS 通勤月票','系統異常／繁忙'],19],
  [['交易障礙','生活服務','TPASS 通勤月票','其他'],6],
  [['設備叫修','列印設備','輸出異常','紙張卡住'],28],
  [['設備叫修','列印設備','輸出異常','畫面提示'],10],
  [['票券服務','票券查詢','查詢功能','交易紀錄'],16],
  [['付款問題','電子支付','交易狀態','付款未完成'],24]
];

function authenticated(req) {
  const expected = Buffer.from('Basic ' + Buffer.from(process.env.APP_USERNAME + ':' + process.env.APP_PASSWORD).toString('base64'));
  const actual = Buffer.from(req.headers.authorization ?? '');
  return actual.length === expected.length && timingSafeEqual(actual,expected);
}

function driveAuth() {
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    const {client_email,key_id,private_key} = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    return new JWT({email:client_email,key:private_key,keyId:key_id,scopes:[scope]});
  }
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) throw new Error('Missing Drive credentials');
  const auth = new OAuth2Client(GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET);
  auth.setCredentials({refresh_token:GOOGLE_REFRESH_TOKEN});
  return auth;
}

async function driveFiles(auth, parent) {
  if (!/^[\w-]+$/.test(parent)) throw new Error('Invalid folder ID');
  const files = [];
  let pageToken;
  do {
    const params = new URLSearchParams({
      q: "'" + parent + "' in parents and trashed = false",
      fields:'nextPageToken,incompleteSearch,files(id,name,mimeType,size,capabilities/canDownload)',
      pageSize:'1000',supportsAllDrives:'true',includeItemsFromAllDrives:'true'
    });
    if (pageToken) params.set('pageToken',pageToken);
    const {data} = await auth.request({url:'https://www.googleapis.com/drive/v3/files?' + params});
    if (data.incompleteSearch) throw new Error('Incomplete Drive result');
    files.push(...(data.files ?? []));
    pageToken = data.nextPageToken;
  } while (pageToken);
  return files;
}

async function catalog(auth, folderId, year) {
  const years = (await driveFiles(auth,folderId))
    .filter(item => item.mimeType === folderType && /^\d{4}年/.test(item.name) && (!year || item.name.startsWith(year)));
  const results = await Promise.all(years.map(async folder => {
    const children = await driveFiles(auth,folder.id);
    return children.flatMap(item => {
      const match = item.name.match(filePattern);
      return match && folder.name.startsWith(match[1]) ? [[match[1] + '-' + match[2], item]] : [];
    });
  }));
  const byMonth = new Map();
  for (const [month,item] of results.flat()) {
    if (!byMonth.has(month)) byMonth.set(month,[]);
    byMonth.get(month).push(item);
  }
  return byMonth;
}

export default async function handler(req,res) {
  function send(status,payload) {
    res.statusCode = status;
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.setHeader('Cache-Control','private, no-store');
    res.end(JSON.stringify(payload));
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow','GET');
    return send(405,{error:'只接受 GET 請求。'});
  }
  const month = new URL(req.url,'http://localhost').searchParams.get('month');
  if (month !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return send(400,{error:'月份格式錯誤。'});
  const folderId = process.env.DRIVE_FOLDER_ID;
  if (!folderId) {
    if (month === null) return send(200,{months:demoMonths,demo:true});
    if (!demoMonths.includes(month)) return send(404,{error:'找不到指定的示範月份。'});
    return send(200,{root:toTree(demoRows.map(([path,count]) => ({path,count:month === demoMonths[0] ? count : Math.round(count*0.75)})))});
  }
  if (!process.env.APP_USERNAME || !process.env.APP_PASSWORD) return send(503,{error:'請先設定月報登入帳號與密碼。'});
  if (!authenticated(req)) {
    return send(401,{error:'請登入客服月報。'});
  }
  try {
    const auth = driveAuth();
    const files = await catalog(auth,folderId,month?.slice(0,4));
    if (!month) return send(200,{months:[...files.keys()].sort().reverse(),demo:false});
    const matches = files.get(month) ?? [];
    if (!matches.length) return send(404,{error:'找不到當月報表。'});
    if (matches.length !== 1) return send(409,{error:'當月有多個版本，請在資料夾內保留一份符合命名規則的月報。'});
    const file = matches[0];
    if (file.capabilities?.canDownload === false) return send(403,{error:'Drive 帳號沒有讀取原檔的權限。'});
    const {data} = await auth.request({
      url:'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(file.id) + '?alt=media&supportsAllDrives=true',
      responseType:'arraybuffer',timeout:25000
    });
    try {
      return send(200,{root:await readWorkbook(Buffer.from(data),process.env.REPORT_SHEET_NAME)});
    } catch (error) {
      const message = /^(?:找不到|報表|分類|發現|總計|計數)/.test(error.message) ? error.message : '無法解析 Excel，請確認檔案格式。';
      return send(422,{error:message});
    }
  } catch (error) {
    console.error('Drive request failed',error.code ?? error.response?.status ?? error.name,String(error.message ?? '').slice(0,200));
    return send(502,{error:'無法讀取 Google Drive。請確認授權和資料夾共享設定。'});
  }
}
