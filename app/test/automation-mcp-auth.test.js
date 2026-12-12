import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateKeyPair, SignJWT } from 'jose';
import { mcpSettings, verifyMcpBearer } from '../lib/automation-mcp-auth.js';

const issuer = 'https://auth.example.neon.tech/neondb/auth';
const resource = 'https://plog.example.test/mcp';
const subject = 'approved-user';

test('MCP configuration requires an explicit HTTPS audience and leaves writes disabled by default', () => {
  assert.equal(mcpSettings({ PLOG_MCP_AUTH_ISSUER: issuer }), null);
  const settings = mcpSettings({ PLOG_MCP_AUTH_ISSUER: issuer, PLOG_MCP_RESOURCE: resource });
  assert.equal(settings.writesEnabled, false);
  assert.equal(settings.metadata, 'https://plog.example.test/.well-known/oauth-protected-resource/mcp');
});

test('MCP accepts only a valid access token for the configured issuer, resource, and owner', async () => {
  const { privateKey, publicKey } = await generateKeyPair('EdDSA');
  const config = { issuer, resource, subject };
  const issue = async (overrides = {}) => {
    const claims = { iss: issuer, aud: resource, sub: subject, scope: 'openid offline_access', exp: Math.floor(Date.now() / 1000) + 30, ...overrides };
    return 'Bearer ' + await new SignJWT(claims).setProtectedHeader({ alg: 'EdDSA' }).setIssuedAt().sign(privateKey);
  };
  assert.equal(await verifyMcpBearer(await issue(), config, publicKey), true);
  assert.equal(await verifyMcpBearer(await issue(), { issuer, resource }, publicKey), false);
  for (const claims of [{ sub: 'another-user' }, { aud: 'https://elsewhere.test/mcp' },
    { iss: issuer + '/other' }, { scope: 'profile' }, { exp: 1 }]) {
    assert.equal(await verifyMcpBearer(await issue(claims), config, publicKey), false);
  }
});
