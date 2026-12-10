const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const envPath = path.join(root, '.env');

if (!fs.existsSync(envPath)) {
  throw new Error('Missing .env. Copy .env.example to .env and fill in the client configuration.');
}

const values = Object.fromEntries(
  fs.readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
    .filter(Boolean)
    .map(([, key, raw]) => [key, raw.replace(/^(['"])(.*)\1$/, '$2')])
);

const supabaseUrl = values.SUPABASE_URL;
const publishableKey = values.SUPABASE_PUBLISHABLE_KEY;
const version = values.SUPABASE_JS_VERSION || '2';

if (!supabaseUrl || !publishableKey) {
  throw new Error('.env must define SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.');
}

const projectUrl = new URL(supabaseUrl);
if (projectUrl.protocol !== 'https:' || !projectUrl.hostname.endsWith('.supabase.co')) {
  throw new Error('SUPABASE_URL must be an HTTPS Supabase project URL.');
}

const config = {
  supabaseUrl: projectUrl.origin,
  supabaseAnonKey: publishableKey,
  accountEmailDomain: values.SUPABASE_ACCOUNT_EMAIL_DOMAIN || '',
  supabaseJsUrl: `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@${encodeURIComponent(version)}/dist/umd/supabase.min.js`,
  supabaseFunctionsUrl: values.SUPABASE_FUNCTIONS_URL || `${projectUrl.origin}/functions/v1/sgm-api`,
};
const source = `window.SGM_CONFIG = Object.freeze(${JSON.stringify(config)});\n`;

for (const target of [
  path.join(root, 'supabase-config.js'),
  path.join(root, 'angular-app', 'public', 'supabase-config.js'),
]) {
  fs.writeFileSync(target, source, { encoding: 'utf8', flag: 'w' });
}
