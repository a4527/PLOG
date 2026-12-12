import { createAuthClient } from '@neon/auth';

const screen = document.querySelector('main');
const status = document.querySelector('#status');
const params = new URLSearchParams(location.search);
const auth = createAuthClient(screen.dataset.issuer);

async function login(setup) {
  const form = document.querySelector('form');
  const button = form.querySelector('button');
  if (!setup && !params.get('client_id')) {
    button.disabled = true;
    status.textContent = 'ChatGPT의 PLOG 연결 화면에서 로그인을 시작해 주세요.';
    return;
  }
  const { data } = await auth.getSession();
  if (data?.user) {
    button.disabled = true;
    if (setup) {
      form.hidden = true;
      status.textContent = `로그인이 확인됐습니다. 아래 연결 ID를 Codex 채팅에 알려주세요. 연결 ID는 비밀번호나 인증 코드가 아닙니다. ${data.user.id}`;
      return;
    }
    const { error } = await auth.oauth2.continue({ selected: true });
    if (error) status.textContent = '이 연결 요청이 만료됐습니다. ChatGPT에서 다시 시작해 주세요.';
    return;
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = '로그인 링크를 보내는 중입니다.';
    try {
      const { error } = await auth.signIn.magicLink({
        email: document.querySelector('#email').value,
        callbackURL: location.href,
      });
      status.textContent = error ? '링크를 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.' :
        '이메일을 확인하고 같은 브라우저에서 로그인 링크를 열어 주세요.';
    } catch {
      status.textContent = '링크를 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
    } finally {
      button.disabled = false;
    }
  });
}

async function consent() {
  const { data, error } = await auth.oauth2.publicClient({ query: { client_id: params.get('client_id') ?? '' } });
  if (error || !data) {
    status.textContent = '이 연결 요청이 만료됐습니다. ChatGPT에서 다시 시작해 주세요.';
    return;
  }
  document.querySelector('#client').textContent = data.client_name ?? '연결을 요청한 앱';
  for (const [selector, accept] of [['#allow', true], ['#deny', false]]) {
    const button = document.querySelector(selector);
    button.disabled = false;
    button.addEventListener('click', async () => {
      document.querySelector('#allow').disabled = true;
      document.querySelector('#deny').disabled = true;
      try {
        const result = await auth.oauth2.consent({ accept });
        if (result.error) throw new Error('Consent failed');
      } catch {
        status.textContent = '응답을 전달하지 못했습니다. ChatGPT에서 다시 시작해 주세요.';
      }
    }, { once: true });
  }
}

void (screen.dataset.screen === 'consent' ? consent() : login(screen.dataset.screen === 'setup')).catch(() => {
  status.textContent = '연결 정보를 읽지 못했습니다. ChatGPT에서 다시 시작해 주세요.';
});
