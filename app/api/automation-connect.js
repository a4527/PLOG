import { mcpSettings } from '../lib/automation-mcp-auth.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const settings = mcpSettings();
  if (!settings) return res.status(503).send('PLOG 연결은 현재 사용할 수 없습니다.');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).end();
  }
  const consent = req.query?.view === 'consent';
  const setup = req.query?.view === 'setup';
  if (setup && settings.subject) return res.status(404).send('PLOG 연결 계정 설정을 완료했습니다.');
  const issuer = new URL(settings.issuer);
  const title = consent ? 'PLOG 연결 승인' : setup ? 'PLOG 연결 계정 설정' : 'PLOG 연결 로그인';
  const form = consent
    ? '<p id="client"></p><p>이 앱이 공고를 조회하고, 검증된 공고와 출처를 저장하도록 허용합니다.</p><button type="button" id="allow" disabled>연결 승인</button> <button type="button" id="deny" disabled>거부</button>'
    : '<form><label for="email">이메일</label><input id="email" type="email" autocomplete="email" required><button type="submit">로그인 링크 보내기</button></form>';

  res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self'; style-src 'self'; connect-src ${issuer.origin}; frame-src ${issuer.origin}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`);
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(`<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="/automation-connect.css">
<script type="module" src="/automation-connect.bundle.js"></script>
</head>
<body>
<main data-issuer="${issuer.href.replaceAll('&', '&amp;')}" data-screen="${consent ? 'consent' : setup ? 'setup' : 'login'}">
<h1>${title}</h1>
${form}
<p id="status" role="status" aria-live="polite"></p>
</main>
</body>
</html>`);
}
