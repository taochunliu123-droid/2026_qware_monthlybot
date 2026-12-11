import { defineConfig, loadEnv } from 'vite';
import handler from './api/report.js';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode,process.cwd(),'');
  for (const key of ['DRIVE_FOLDER_ID','REPORT_SHEET_NAME','GOOGLE_SERVICE_ACCOUNT_JSON','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN','APP_USERNAME','APP_PASSWORD']) {
    if (env[key] !== undefined) process.env[key] = env[key];
  }
  return {plugins:[{
    name:'local-report-api',
    configureServer(server) {
      server.middlewares.use((req,res,next) => {
        if (req.url.split('?')[0] === '/api/report') return handler(req,res).catch(next);
        next();
      });
    }
  }]};
});
