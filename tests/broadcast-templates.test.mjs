import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BROADCAST_THEME_PRESETS,
  DEFAULT_BROADCAST_DESIGN,
  STARTER_BROADCAST_TEMPLATES,
  interpolateBroadcastText,
  sanitizeBroadcastDesign,
} from '../shared/broadcast-template.mjs';
import { communicationMessage } from '../server/communication-message.mjs';
import { routeContract } from '../server/authorization.mjs';

const UUID = '11111111-1111-4111-8111-111111111111';
const ORIGIN = 'https://sistema.adtis.app.br';

test('sanitizeBroadcastDesign valida temas, tipografia, cores, estúdio e até 8 blocos estruturados sem HTML livre', () => {
  assert.deepEqual(sanitizeBroadcastDesign(), DEFAULT_BROADCAST_DESIGN);
  assert.deepEqual(sanitizeBroadcastDesign({}), DEFAULT_BROADCAST_DESIGN);

  const custom = sanitizeBroadcastDesign({
    layout: 'centered',
    brandLabel: 'ADTIS · DISEC',
    showLogo: true,
    logoSize: 'lg',
    headerBadge: 'evento',
    accentColor: '#1D4ED8',
    canvasBg: '#eff6ff',
    cardBg: '#ffffff',
    textColor: '#0f172a',
    ctaTextColor: '#ffffff',
    fontFamily: 'georgia',
    fontSize: 'lg',
    borderRadius: 'pill',
    density: 'spacious',
    contentWidth: 'wide',
    bodyAlign: 'center',
    lineHeight: 'relaxed',
    cardShadow: 'soft',
    headerAlign: 'center',
    eyebrow: 'CICLO 2027',
    subtitle: 'Orientações de abertura',
    preheader: 'Veja as datas na mensagem',
    ctaLabel: 'Abrir portal',
    ctaPath: '/pages/portal-empresa.html',
    showCta: false,
    ctaStyle: 'pill',
    ctaAlign: 'center',
    signatureName: 'Maria Silva',
    signatureRole: 'Coordenação',
    footerText: 'Nota extra',
    contactEmail: 'Contato@ADTIS.org.br',
    showDateStamp: true,
    blocksPosition: 'before',
    blocks: [
      { type: 'callout', tone: 'warning', title: 'Aviso', text: 'Prazo até sexta.' },
      { type: 'bullets', title: 'Checklist', items: ['Item 1', 'Item 2'] },
      { type: 'stats', items: [{ label: 'Prazo', value: '5 d' }] },
      { type: 'steps', title: 'Roteiro', items: [{ title: 'Passo 1', text: 'Fazer triagem' }] },
      { type: 'keyvalue', title: 'Ficha', items: [{ label: 'Local', value: 'Sala virtual' }] },
      { type: 'button', label: 'Minha identidade', path: '/pages/identidade.html', style: 'outline', align: 'center' },
      { type: 'quote', text: 'Foco no SUS.', author: 'DISEC' },
      { type: 'divider' },
    ],
  });
  assert.equal(custom.accentColor, '#1d4ed8');
  assert.equal(custom.layout, 'centered');
  assert.equal(custom.showLogo, true);
  assert.equal(custom.headerBadge, 'evento');
  assert.equal(custom.contactEmail, 'contato@adtis.org.br');
  assert.equal(custom.blocks.length, 8);

  for (const bad of [
    'banner',
    [],
    { unknown: 1 },
    { layout: 'free-html' },
    { accentColor: 'red' },
    { canvasBg: 'white' },
    { fontFamily: 'comic' },
    { fontSize: 'xl' },
    { ctaStyle: 'neon' },
    { blocksPosition: 'top' },
    { brandLabel: 'A' },
    { brandLabel: 'Linha 1\nLinha 2' },
    { ctaPath: 'https://evil.example/phishing' },
    { ctaPath: '//evil.example' },
    { showCta: 'yes' },
    { showLogo: 'yes' },
    { logoSize: 'huge' },
    { headerBadge: 'vip' },
    { contentWidth: 'xxl' },
    { bodyAlign: 'justify' },
    { lineHeight: 'double' },
    { cardShadow: 'neon' },
    { contactEmail: 'invalido' },
    { showDateStamp: 1 },
    { footerText: 'x'.repeat(301) },
    { blocks: [{ type: 'script', text: 'alert(1)' }] },
    { blocks: [{ type: 'button', label: 'Externo', path: 'https://evil.example', style: 'solid', align: 'left' }] },
    { blocks: [{ type: 'steps', title: 'R', items: [] }] },
    { blocks: [{ type: 'keyvalue', title: 'K', items: [{ label: '', value: 'V' }] }] },
    { blocks: Array(9).fill({ type: 'divider' }) },
    { blocks: [{ type: 'callout', tone: 'danger', title: 'A', text: 'B' }] },
  ]) {
    assert.throws(() => sanitizeBroadcastDesign(bad), /INVALID_BROADCAST_TEMPLATE/);
  }
  assert.ok(STARTER_BROADCAST_TEMPLATES.length >= 5);
  assert.ok(BROADCAST_THEME_PRESETS.length >= 4);
});

test('routeContract restringe broadcast-templates ao superadmin global', () => {
  assert.deepEqual(routeContract('GET /api/communication/broadcast-templates'), { action: 'superadmin.manage', global: true });
  assert.deepEqual(routeContract('POST /api/communication/broadcast-templates'), { action: 'superadmin.manage', global: true });
  assert.deepEqual(routeContract(`PUT /api/communication/broadcast-templates/${UUID}`), { action: 'superadmin.manage', global: true });
  assert.deepEqual(routeContract(`DELETE /api/communication/broadcast-templates/${UUID}`), { action: 'superadmin.manage', global: true });
});

test('interpolateBroadcastText substitui tokens de destinatário com fallbacks seguros', () => {
  const fixedNow = new Date('2027-03-15T15:00:00Z');
  assert.equal(
    interpolateBroadcastText('Olá, {{primeiro_nome}} ({{nome}}) · {{perfil}} · {{data}}', { name: 'Ana Paula Costa', role: 'ANALISTA' }, fixedNow),
    'Olá, Ana (Ana Paula Costa) · Analista · 15/03/2027',
  );
  assert.equal(
    interpolateBroadcastText('Olá, {{primeiro_nome}} · {{perfil}}', null, fixedNow),
    'Olá, Equipe · Participante',
  );
  assert.equal(
    interpolateBroadcastText('Texto sem variáveis'),
    'Texto sem variáveis',
  );
});

test('communicationMessage renderiza os 4 layouts, 8 blocos e escapa XSS mesmo após interpolação do destinatário', () => {
  for (const layout of ['classic', 'banner', 'minimal', 'centered']) {
    const msg = communicationMessage({
      kind: 'ADMIN_BROADCAST',
      origin: ORIGIN,
      broadcast: {
        subject: 'Chamada para {{primeiro_nome}} <script>2027</script>',
        body: 'Olá, {{nome}} ({{perfil}}).\n\nSegundo parágrafo.',
        recipient: { name: '<b>Eva</b> <img src=x onerror=alert(1)>', role: 'ANALISTA' },
        design: {
          layout,
          brandLabel: 'ADTIS <b>Rede</b>',
          showLogo: true,
          logoSize: 'lg',
          headerBadge: 'evento',
          accentColor: '#6d28d9',
          canvasBg: '#f8fafc',
          cardBg: '#ffffff',
          textColor: '#1e293b',
          ctaTextColor: '#ffffff',
          fontFamily: 'georgia',
          fontSize: 'lg',
          borderRadius: 'pill',
          density: 'spacious',
          contentWidth: 'wide',
          bodyAlign: 'center',
          lineHeight: 'relaxed',
          cardShadow: 'soft',
          headerAlign: 'center',
          eyebrow: 'TAG <img src=x>',
          subtitle: 'Sub <svg>',
          preheader: 'Resumo <b/>',
          ctaLabel: 'Ir ao <Portal>',
          ctaPath: '/pages/portal-empresa.html',
          showCta: layout !== 'minimal',
          ctaStyle: 'outline',
          ctaAlign: 'center',
          signatureName: 'Assinatura <b/>',
          signatureRole: 'Diretoria',
          footerText: 'Rodapé <custom> seguro',
          contactEmail: 'suporte@adtis.org.br',
          showDateStamp: true,
          blocksPosition: 'after',
          blocks: [
            { type: 'callout', tone: 'info', title: 'Alerta <1>', text: 'Texto destaque' },
            { type: 'bullets', title: 'Itens', items: ['Ponto <b>A</b>'] },
            { type: 'stats', items: [{ label: 'Meta', value: '10' }] },
            { type: 'steps', title: 'Etapas', items: [{ title: 'Passo 1', text: 'Conferir <i>dados</i>' }] },
            { type: 'keyvalue', title: 'Agenda', items: [{ label: 'Horário', value: '10h00' }] },
            { type: 'button', label: 'Identidade', path: '/pages/identidade.html', style: 'pill', align: 'center' },
            { type: 'quote', text: 'Citação institucional', author: 'Equipe' },
            { type: 'divider' },
          ],
        },
      },
    });
    assert.equal(msg.url, `${ORIGIN}/pages/portal-empresa.html`);
    assert.doesNotMatch(msg.html, /<script>|<b>Rede|<Portal>|<custom>|<img|<svg|<b>A<\/b>|<b>Eva|<i\b/);
    assert.match(msg.html, /&lt;b&gt;Eva&lt;\/b&gt; &lt;img src=x onerror=alert\(1\)&gt;/);
    assert.match(msg.html, /&lt;script&gt;2027&lt;\/script&gt;/);
    assert.match(msg.html, /ADTIS &lt;b&gt;Rede&lt;\/b&gt;/);
    assert.match(msg.html, /#6d28d9/);
    assert.match(msg.html, /Georgia/);
    assert.match(msg.html, /Evento/);
    assert.match(msg.html, /Contato institucional: suporte@adtis\.org\.br/);
    assert.match(msg.html, /Enviado em \d{2}\/\d{2}\/\d{4}/);
    assert.match(msg.html, /10h00/);
    assert.match(msg.html, /\/pages\/identidade\.html/);
    assert.match(msg.text, /\[Evento\]/);
    assert.match(msg.text, /1\. Passo 1 — Conferir <i>dados<\/i>/);
    assert.match(msg.text, /Horário: 10h00/);
    assert.match(msg.text, /Identidade: https:\/\/sistema\.adtis\.app\.br\/pages\/identidade\.html/);
    assert.match(msg.text, /\[Alerta <1>\]/);
    assert.match(msg.text, /\* Ponto <b>A<\/b>/);
    assert.match(msg.text, /Meta: 10/);
    assert.match(msg.text, /Rodapé <custom> seguro/);
    if (layout === 'minimal') {
      assert.doesNotMatch(msg.html, /Ir ao &lt;Portal&gt;/);
    } else {
      assert.match(msg.html, /Ir ao &lt;Portal&gt;/);
    }
  }
});
