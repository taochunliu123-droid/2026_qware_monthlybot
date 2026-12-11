import ExcelJS from 'exceljs';

function node(label) {
  return { label, count: 0, children: [] };
}

export function toTree(entries) {
  const root = node('全部案件');
  const indexes = new WeakMap();
  for (const { path, count } of entries) {
    let parent = root;
    parent.count += count;
    for (const label of path) {
      if (!indexes.has(parent)) indexes.set(parent, new Map());
      const children = indexes.get(parent);
      if (!children.has(label)) {
        const child = node(label);
        children.set(label, child);
        parent.children.push(child);
      }
      parent = children.get(label);
      parent.count += count;
    }
  }
  function sort(parent) {
    parent.children.sort((a,b) => b.count-a.count || a.label.localeCompare(b.label,'zh-Hant'));
    parent.children.forEach(sort);
  }
  sort(root);
  return root;
}

const normalize = value => String(value ?? '').normalize('NFKC').trim();
const classify = /^(?:分類|類別)\s*([1-4])$/;
const grand = /^(?:總計|合計|Grand Total)$/i;
const subtotal = /\s+(?:總計|合計|小計|Total)$/i;

// Raw case list: one row per case, header row has 分類1～4 and no count column.
function readRawSheet(workbook, sheetName) {
  const found = [];
  for (const sheet of workbook.worksheets) {
    if (sheetName && sheet.name !== sheetName) continue;
    for (let number = 1; number <= Math.min(10, sheet.rowCount); number++) {
      const columns = [];
      let countColumn = false;
      sheet.getRow(number).eachCell((cell,index) => {
        const text = normalize(cell.text);
        const match = text.match(classify);
        if (match) columns[Number(match[1])-1] = index;
        if (/^(?:計數|件數|Count)(?:$|\s|[-:])/i.test(text)) countColumn = true;
      });
      if (columns.filter(Boolean).length === 4 && !countColumn) {
        found.push({sheet,number,columns});
        break;
      }
    }
  }
  if (found.length !== 1) return null;
  const {sheet,number,columns} = found[0];
  const counts = new Map();
  for (let index = number+1; index <= sheet.rowCount; index++) {
    const row = sheet.getRow(index);
    if (!row.hasValues) continue;
    const path = columns.map(column => normalize(row.getCell(column).text) || '（未分類）');
    if (path.every(label => label === '（未分類）')) continue;
    const key = JSON.stringify(path);
    counts.set(key,(counts.get(key) ?? 0) + 1);
  }
  if (!counts.size) return null;
  return toTree([...counts].map(([key,count]) => ({path:JSON.parse(key),count})));
}

export async function readWorkbook(bytes, sheetName) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const raw = readRawSheet(workbook, sheetName);
  if (raw) return raw;
  const candidates = [];
  for (const sheet of workbook.worksheets) {
    if (sheetName && sheet.name !== sheetName) continue;
    sheet.eachRow((row, number) => {
      if (number > 40) return;
      const columns = [];
      let countColumn;
      row.eachCell((cell,index) => {
        const text = normalize(cell.text);
        const match = text.match(classify);
        if (match) columns[Number(match[1])-1] = index;
        if (/^(?:計數|件數|Count)(?:$|\s|[-:])/i.test(text)) countColumn = index;
      });
      if (columns.filter(Boolean).length === 4 && countColumn) candidates.push({sheet,number,columns,countColumn});
    });
  }
  if (candidates.length !== 1) throw new Error('找不到唯一的分類統計表。請確認工作表名稱與分類 1～4、計數欄位。');
  const {sheet,number,columns,countColumn} = candidates[0];
  const entries = [];
  const totals = [];
  const context = Array(4).fill('');
  const paths = new Set();
  let expected;
  for (let index = number+1; index <= sheet.rowCount; index++) {
    const row = sheet.getRow(index);
    const texts = columns.map(column => normalize(row.getCell(column).text));
    const cell = row.getCell(countColumn);
    const raw = typeof cell.value === 'object' && cell.value !== null ? cell.result : cell.value;
    if (raw === null && !texts.some(Boolean)) continue;
    if (raw === null || raw === undefined || !/^\d+$/.test(normalize(raw).replaceAll(',',''))) {
      if (entries.length && expected !== undefined && !texts.some(Boolean)) continue;
      throw new Error('報表內有無法辨識的計數值，請確認 Excel 已重新整理並儲存。');
    }
    if (expected !== undefined) throw new Error('總計下方仍有統計資料，請確認工作表格式。');
    const count = Number(normalize(raw).replaceAll(',',''));
    if (!Number.isSafeInteger(count)) throw new Error('計數超出可安全處理的範圍。');
    if (texts.some(text => grand.test(text))) {
      expected = count;
      continue;
    }
    const totalIndex = texts.findIndex(text => subtotal.test(text));
    if (totalIndex !== -1) {
      const label = texts[totalIndex].replace(subtotal,'');
      const path = texts.slice(0,totalIndex).map((text,i) => text || context[i]).concat(label);
      totals.push({path,count});
      continue;
    }
    if (!texts.some(Boolean) || !texts[3]) throw new Error('發現未展開的分類或無法辨識的統計列，請確認分類 4 已展開。');
    for (let i=0; i<4; i++) {
      if (!texts[i]) continue;
      if (texts[i] !== context[i]) context.fill('',i+1);
      context[i] = texts[i];
    }
    if (context.some(label => !label)) throw new Error('分類階層有空缺，請確認統計表格式。');
    const key = JSON.stringify(context);
    if (paths.has(key)) throw new Error('報表出現重複的完整分類。');
    paths.add(key);
    entries.push({path:[...context],count});
  }
  if (!entries.length && expected !== 0) throw new Error('找不到可用的分類計數。');
  const root = toTree(entries);
  if (expected !== undefined && root.count !== expected) throw new Error('分類計數與 Excel 總計不一致。');
  for (const {path,count} of totals) {
    const item = path.reduce((parent,label) => parent?.children.find(child => child.label === label),root);
    if (!item || item.count !== count) throw new Error('分類計數與 Excel 小計不一致。');
  }
  return root;
}
