const app = document.getElementById('app');

const state = {
  user: null,
  page: 'inicio',
  exchangeTab: 'recebidas',
  catalogSearch: '',
  catalogCondition: '',
  modalBookId: null
};

const API = async (url, options = {}) => {
  const config = {
    credentials: 'same-origin',
    ...options,
    headers: { ...(options.headers || {}) }
  };
  if (options.body && typeof options.body !== 'string') {
    config.headers['Content-Type'] = 'application/json';
    config.body = JSON.stringify(options.body);
  }
  const response = await fetch(url, config);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : { message: await response.text() };
  if (!response.ok) throw new Error(data.message || 'Não foi possível concluir a solicitação.');
  return data;
};

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

const formatDate = value => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('pt-BR');
};

const labelCondition = condition => ({ ruim: 'Precisa de cuidados', medio: 'Bom estado', bom: 'Ótimo estado' }[condition] || 'Não informado');
const labelStatus = status => ({ ativo: 'Disponível', inativo: 'Pausado', reservado: 'Em troca', trocado: 'Trocado', banido: 'Removido' }[status] || status);
const statusClass = status => ({ ativo: 'green', inativo: 'yellow', reservado: 'blue', trocado: '', banido: 'red', pendente: 'yellow', aceita: 'green', em_andamento: 'blue', concluida: 'green', recusada: 'red', cancelada: '' }[status] || '');
const statusExchangeLabel = status => ({ pendente: 'Aguardando resposta', aceita: 'Aguardando confirmação', em_andamento: 'Confirmação parcial', concluida: 'Concluída', recusada: 'Recusada', cancelada: 'Cancelada' }[status] || status);
const avatar = (url, name = '') => url ? `<img class="user-avatar" src="${escapeHtml(url)}" alt="Foto de ${escapeHtml(name)}">` : `<span class="user-avatar avatar-fallback">${escapeHtml((name || 'U').trim().charAt(0).toUpperCase())}</span>`;
const cover = (book, extraClass = '') => book && book.image
  ? `<div class="${extraClass || 'book-cover'}"><img src="${escapeHtml(book.image)}" alt="Capa de ${escapeHtml(book.title)}"></div>`
  : `<div class="${extraClass || 'book-cover'}"><span class="book-placeholder">📚</span></div>`;

function setPage(page) {
  state.page = page;
  if (location.hash !== `#${page}`) location.hash = page;
  else render();
}

function toast(message, type = 'success') {
  let element = document.getElementById('toast');
  if (!element) return;
  element.textContent = message;
  element.className = `toast show${type === 'error' ? ' error' : ''}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove('show'), 3200);
}

function modal(content, wide = false) {
  const host = document.getElementById('modal-host');
  if (!host) return;
  host.innerHTML = `<div class="modal-backdrop"><section class="modal${wide ? ' modal-wide' : ''}" role="dialog" aria-modal="true">${content}</section></div>`;
  const backdrop = host.querySelector('.modal-backdrop');
  backdrop.style.cssText = 'position:fixed;inset:0;z-index:50;background:rgba(21,36,29,.48);backdrop-filter:blur(4px);display:grid;place-items:center;padding:18px;';
}

function closeModal() {
  const host = document.getElementById('modal-host');
  if (host) host.innerHTML = '';
}

function authPage(type) {
  const register = type === 'cadastro';
  app.innerHTML = `
    <div class="auth-page">
      <aside class="auth-aside">
        <a class="brand" href="#login"><span class="brand-mark"><img src="/assets/logo-bookswap.png" alt=""></span><span class="brand-name">Book<span>Swap</span></span></a>
        <div class="auth-copy">
          <span class="eyebrow">Uma estante compartilhada</span>
          <h1>Livros bons merecem <span>novas histórias.</span></h1>
          <p>Encontre sua próxima leitura, ofereça aqueles livros que já cumpriram seu papel e conheça pessoas que também amam ler.</p>
          <div class="auth-quote">“Um livro é uma janela pela qual você pode entrar em outros mundos.”</div>
        </div>
        <div class="auth-bottom">BookSwap · Compartilhe leituras, multiplique histórias.</div>
      </aside>
      <main class="auth-main">
        <div class="auth-top-mobile"><a class="brand" href="#login"><span class="brand-mark"><img src="/assets/logo-bookswap.png" alt=""></span><span class="brand-name">Book<span>Swap</span></span></a></div>
        <section class="auth-form-wrap">
          <span class="eyebrow">${register ? 'Faça parte da comunidade' : 'Bem-vindo de volta'}</span>
          <h2>${register ? 'Crie sua conta' : 'Entre na sua conta'}</h2>
          <p>${register ? 'Só precisamos de alguns dados para começar.' : 'Entre e descubra livros esperando por uma nova estante.'}</p>
          <form id="${register ? 'register-form' : 'login-form'}" class="form-stack" novalidate>
            ${register ? `
              <div class="form-field"><label for="name">Nome completo</label><input id="name" name="name" autocomplete="name" placeholder="Como podemos te chamar?" required maxlength="80"></div>
              <div class="form-field"><label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="email" placeholder="voce@email.com" required></div>
              <div class="form-grid">
                <div class="form-field"><label for="phone">Telefone com DDD</label><input id="phone" name="phone" inputmode="numeric" autocomplete="tel" placeholder="(45) 99999-9999" required></div>
                <div class="form-field"><label for="cpf">CPF</label><input id="cpf" name="cpf" inputmode="numeric" placeholder="Somente números" required></div>
              </div>
              <div class="form-grid">
                <div class="form-field"><label for="password">Senha</label><input id="password" name="password" type="password" autocomplete="new-password" minlength="8" placeholder="Mínimo de 8 caracteres" required></div>
                <div class="form-field"><label for="confirmPassword">Confirme a senha</label><input id="confirmPassword" name="confirmPassword" type="password" autocomplete="new-password" placeholder="Repita sua senha" required></div>
              </div>
              <p class="form-hint">Seus dados pessoais não são exibidos no catálogo.</p>
            ` : `
              <div class="form-field"><label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="email" placeholder="voce@email.com" required></div>
              <div class="form-field"><label for="password">Senha</label><input id="password" name="password" type="password" autocomplete="current-password" placeholder="Sua senha" required></div>
            `}
            <div id="auth-feedback" aria-live="polite"></div>
            <button class="btn btn-primary btn-wide" type="submit">${register ? 'Criar minha conta' : 'Entrar' } <span aria-hidden="true">→</span></button>
          </form>
          <div class="auth-switch">${register ? 'Já tem uma conta?' : 'Ainda não tem conta?'} <a href="#${register ? 'login' : 'cadastro'}">${register ? 'Fazer login' : 'Cadastre-se'}</a></div>
        </section>
      </main>
    </div>
    <div id="toast" class="toast"></div>
  `;
}

function navItems() {
  const items = [
    ['inicio', '⌂', 'Explorar'],
    ['meus-livros', '▤', 'Meus livros'],
    ['trocas', '⇄', 'Minhas trocas'],
    ['perfil', '◉', 'Meu perfil'],
    ['enderecos', '⌖', 'Endereços']
  ];
  if (state.user?.role === 'ADMINISTRADOR') items.push(['admin', '⚙', 'Administração']);
  return items;
}

function navButton([page, icon, label], active) {
  return `<button class="nav-item${active === page ? ' active' : ''}" type="button" data-nav="${page}"><span class="nav-icon">${icon}</span><span>${label}</span></button>`;
}

function appShell(page) {
  const items = navItems();
  const userPhoto = state.user?.photo || '/assets/avatar-default.svg';
  return `
    <div class="app-shell">
      <header class="topbar">
        <a class="brand" href="#inicio"><span class="brand-mark"><img src="/assets/logo-bookswap.png" alt=""></span><span class="brand-name">Book<span>Swap</span></span></a>
        <form class="topbar-search" id="top-search-form"><span>⌕</span><input id="top-search" name="search" type="search" value="${escapeHtml(state.catalogSearch)}" placeholder="Procure por título, autor..." aria-label="Buscar livros"></form>
        <div class="topbar-user">
          <div class="user-name">${escapeHtml(state.user?.name || '')}</div>
          <img class="user-avatar" src="${escapeHtml(userPhoto)}" alt="Sua foto">
          <button class="icon-btn" type="button" data-action="logout" title="Sair da conta" aria-label="Sair">↗</button>
        </div>
      </header>
      <div class="app-layout">
        <aside class="sidebar">
          <div class="sidebar-label">Menu principal</div>
          <nav class="side-nav">${items.map(item => navButton(item, page)).join('')}</nav>
          <div class="sidebar-note"><strong>Uma troca, uma nova história.</strong>Seu próximo livro favorito pode estar na estante de alguém pertinho de você.</div>
          <button class="nav-item" type="button" data-action="logout" style="margin-top:16px"><span class="nav-icon">↗</span><span>Sair da conta</span></button>
        </aside>
        <main class="main-content" id="main-content"><div class="boot-screen"><div class="loader"></div><span>Carregando...</span></div></main>
      </div>
      <nav class="mobile-nav">${items.filter(item => item[0] !== 'admin').map(item => navButton(item, page)).join('')}</nav>
      <div id="modal-host" class="modal-host"></div>
      <div id="toast" class="toast" role="status" aria-live="polite"></div>
    </div>
  `;
}

function pageHeading(kicker, title, description, action = '') {
  return `<div class="page-heading"><div><span class="section-kicker">${kicker}</span><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}

function emptyState(emoji, title, message, button = '') {
  return `<div class="empty-state"><div class="empty-emoji">${emoji}</div><h3>${title}</h3><p>${message}</p>${button}</div>`;
}

async function renderHome() {
  const query = new URLSearchParams();
  if (state.catalogSearch) query.set('search', state.catalogSearch);
  if (state.catalogCondition) query.set('condition', state.catalogCondition);
  const [books, myBooks, exchanges] = await Promise.all([
    API(`/api/books?${query.toString()}`),
    API('/api/books?owner=me'),
    API('/api/exchanges')
  ]);
  const cards = books.length ? `<div class="book-grid">${books.map(book => `
    <article class="book-card">
      ${cover(book)}
      <div class="book-card-body">
        <span class="pill green">${escapeHtml(labelCondition(book.condition))}</span>
        <h3>${escapeHtml(book.title)}</h3>
        <div class="book-author">${escapeHtml(book.author || 'Autor não informado')}</div>
        <p class="book-description">${escapeHtml(book.description)}</p>
        <div class="book-card-bottom"><div class="book-owner">${book.owner?.photo ? `<img src="${escapeHtml(book.owner.photo)}" alt="">` : `<img src="/assets/avatar-default.svg" alt="">`}<span>${escapeHtml(book.owner?.name || 'Leitor')}</span></div><button class="btn btn-secondary btn-small" type="button" data-action="open-book" data-id="${book.id}">Ver livro</button></div>
      </div>
    </article>`).join('')}</div>` : emptyState('📚', 'Nenhum livro por aqui ainda', state.catalogSearch || state.catalogCondition ? 'Tente mudar os filtros da busca.' : 'Seja a primeira pessoa a anunciar um livro nesta estante.', `<button class="btn btn-primary" type="button" data-action="new-book">Anunciar um livro</button>`);
  return `
    <section class="welcome-banner">
      <div><span class="eyebrow">Bem-vindo ao BookSwap, ${escapeHtml(state.user.name.split(' ')[0])}</span><h1>Uma boa leitura pode <span>começar com uma troca.</span></h1><p>Explore os livros anunciados pela comunidade e encontre sua próxima história favorita.</p><button class="btn btn-primary" type="button" data-action="new-book">＋ Anunciar meu livro</button></div>
      <div class="welcome-art" aria-hidden="true">📚</div>
    </section>
    <section class="stats-row">
      <div class="stat-card"><span>Livros disponíveis</span><strong>${books.length}</strong></div>
      <div class="stat-card"><span>Seus anúncios</span><strong>${myBooks.length}</strong></div>
      <div class="stat-card"><span>Suas trocas</span><strong>${exchanges.length}</strong></div>
    </section>
    <div class="section-title"><div><h2>Encontre sua próxima leitura</h2><p>Livros anunciados recentemente pela comunidade.</p></div><span class="pill">${books.length} ${books.length === 1 ? 'livro' : 'livros'}</span></div>
    <form class="catalog-toolbar" id="catalog-search-form">
      <input class="search-input" name="search" value="${escapeHtml(state.catalogSearch)}" placeholder="Buscar por título, autor ou descrição..." aria-label="Buscar no catálogo">
      <select name="condition" aria-label="Estado de conservação">
        <option value="">Todos os estados</option>
        <option value="bom" ${state.catalogCondition === 'bom' ? 'selected' : ''}>Ótimo estado</option>
        <option value="medio" ${state.catalogCondition === 'medio' ? 'selected' : ''}>Bom estado</option>
        <option value="ruim" ${state.catalogCondition === 'ruim' ? 'selected' : ''}>Precisa de cuidados</option>
      </select>
      <button class="btn btn-secondary" type="submit">Buscar</button>
    </form>
    ${cards}
  `;
}

async function renderMyBooks() {
  const books = await API('/api/books?owner=me');
  const rows = books.length ? `<div class="book-list">${books.map(book => `
    <article class="book-row">
      ${cover(book, 'book-row-cover')}
      <div class="book-row-info"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h3>${escapeHtml(book.title)}</h3><span class="pill ${statusClass(book.status)}">${escapeHtml(labelStatus(book.status))}</span></div><p>${escapeHtml(book.author || 'Autor não informado')} · ${escapeHtml(labelCondition(book.condition))}</p><p style="margin-top:5px">Publicado em ${formatDate(book.createdAt)}</p></div>
      <div class="book-row-actions">${['ativo','inativo'].includes(book.status) ? `<button class="btn btn-ghost btn-small" type="button" data-action="edit-book" data-id="${book.id}">Editar</button><button class="btn btn-secondary btn-small" type="button" data-action="toggle-book" data-id="${book.id}" data-status="${book.status === 'ativo' ? 'inativo' : 'ativo'}">${book.status === 'ativo' ? 'Pausar' : 'Reativar'}</button><button class="btn btn-danger btn-small" type="button" data-action="delete-book" data-id="${book.id}">Excluir</button>` : `<span class="muted" style="font-size:.8rem">${book.status === 'reservado' ? 'A troca está em andamento' : 'Anúncio finalizado'}</span>`}</div>
    </article>`).join('')}</div>` : emptyState('📖', 'Sua estante ainda está vazia', 'Anuncie um livro que você gostaria de trocar com alguém.', `<button class="btn btn-primary" type="button" data-action="new-book">＋ Cadastrar primeiro livro</button>`);
  return `${pageHeading('Sua biblioteca', 'Meus livros', 'Gerencie os livros que você disponibilizou para troca.', '<button class="btn btn-primary" type="button" data-action="new-book">＋ Anunciar livro</button>')}<section class="panel panel-pad">${rows}</section>`;
}

async function renderExchanges() {
  const exchanges = await API('/api/exchanges');
  const incoming = exchanges.filter(item => Number(item.ownerId) === Number(state.user.id));
  const outgoing = exchanges.filter(item => Number(item.requesterId) === Number(state.user.id));
  const current = state.exchangeTab === 'recebidas' ? incoming : outgoing;
  const content = current.length ? `<div class="book-list">${current.map(item => {
    const isOwner = Number(item.ownerId) === Number(state.user.id);
    const person = isOwner ? item.requester : item.owner;
    const addr = item.status === 'aceita' ? item.meetingAddress : null;
    return `<article class="exchange-card">
      <div class="exchange-visual">${cover(item.requestedBook, 'exchange-cover')}<span style="color:var(--muted)">⇄</span>${cover(item.offeredBook, 'exchange-cover')}</div>
      <div class="exchange-info"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h3>${escapeHtml(item.requestedBook?.title || 'Livro indisponível')}</h3><span class="pill ${statusClass(item.status)}">${escapeHtml(statusExchangeLabel(item.status))}</span></div><p>${isOwner ? 'Proposta recebida de' : 'Proposta enviada para'} <strong>${escapeHtml(person?.name || 'Leitor')}</strong></p><p style="margin-top:5px">Oferecido: ${escapeHtml(item.offeredBook?.title || 'Livro indisponível')}</p>${item.message ? `<p style="margin-top:5px">“${escapeHtml(item.message)}”</p>` : ''}${addr ? `<p style="margin-top:5px">Endereço de ${escapeHtml(person?.name || 'Leitor')} para combinar a entrega: ${escapeHtml(addr.street)}, ${escapeHtml(addr.number)} · ${escapeHtml(addr.city)} - ${escapeHtml(addr.state)} · CEP ${escapeHtml(addr.postalCode)}</p>` : ''}</div>
      <div class="exchange-actions">
        ${isOwner && item.status === 'pendente' ? `<button class="btn btn-primary btn-small" type="button" data-action="exchange-status" data-id="${item.id}" data-status="aceita">Aceitar</button><button class="btn btn-danger btn-small" type="button" data-action="exchange-status" data-id="${item.id}" data-status="recusada">Recusar</button>` : ''}
        ${!isOwner && ['pendente','aceita'].includes(item.status) ? `<span class="muted" style="font-size:.82rem">${item.status === 'pendente' ? 'Compartilhe este código se a proposta for aceita:' : 'Envie este código ao dono do livro para concluir a troca:'}</span><span class="exchange-code">${escapeHtml(item.secretCode || '------')}</span>` : ''}
        ${isOwner && item.status === 'aceita' ? `<button class="btn btn-secondary btn-small" type="button" data-action="confirm-open" data-id="${item.id}">Confirmar código recebido</button>` : ''}
        ${['pendente','aceita'].includes(item.status) ? `<button class="btn btn-ghost btn-small" type="button" data-action="exchange-status" data-id="${item.id}" data-status="cancelada">Cancelar proposta</button>` : ''}
        ${item.status === 'concluida' ? `<span class="pill green">✓ Troca concluída em ${formatDate(item.updatedAt)} · os livros já mudaram de estante.</span>` : ''}
      </div>
    </article>`;
  }).join('')}</div>` : emptyState('🔄', state.exchangeTab === 'recebidas' ? 'Nenhuma proposta recebida' : 'Você ainda não enviou propostas', state.exchangeTab === 'recebidas' ? 'Quando alguém oferecer um livro pelo seu anúncio, a proposta aparecerá aqui.' : 'Explore o catálogo e envie uma proposta oferecendo um dos seus livros.', state.exchangeTab === 'enviadas' ? '<button class="btn btn-primary" type="button" data-nav="inicio">Explorar livros</button>' : '');
  return `${pageHeading('Conexões entre leitores', 'Minhas trocas', 'Acompanhe propostas enviadas e recebidas, até a confirmação da entrega.')}<div class="tabs"><button class="tab-btn ${state.exchangeTab === 'recebidas' ? 'active' : ''}" type="button" data-action="exchange-tab" data-tab="recebidas">Recebidas <span>(${incoming.length})</span></button><button class="tab-btn ${state.exchangeTab === 'enviadas' ? 'active' : ''}" type="button" data-action="exchange-tab" data-tab="enviadas">Enviadas <span>(${outgoing.length})</span></button></div>${content}`;
}

async function renderProfile() {
  const [myBooks, exchanges] = await Promise.all([API('/api/books?owner=me'), API('/api/exchanges')]);
  const completed = exchanges.filter(item => item.status === 'concluida').length;
  return `${pageHeading('Sua conta', 'Meu perfil', 'Mantenha suas informações atualizadas para facilitar as trocas.')}<section class="panel panel-pad">
    <div class="profile-head"><img src="${escapeHtml(state.user.photo || '/assets/avatar-default.svg')}" alt="Foto de perfil"><div><h2>${escapeHtml(state.user.name)}</h2><p>${escapeHtml(state.user.email)}</p><span class="pill green" style="margin-top:8px">${escapeHtml(state.user.role === 'ADMINISTRADOR' ? 'Administrador' : 'Leitor BookSwap')}</span></div></div>
    <div class="stats-row"><div class="stat-card"><span>Seus anúncios</span><strong>${myBooks.length}</strong></div><div class="stat-card"><span>Trocas concluídas</span><strong>${completed}</strong></div><div class="stat-card"><span>Membro desde</span><strong style="font-size:1.12rem">${formatDate(state.user.createdAt)}</strong></div></div>
    <form id="profile-form" class="form-stack"><div class="section-title"><div><h2>Editar informações</h2><p>Seu e-mail e CPF não são exibidos publicamente.</p></div></div>
      <div class="form-grid"><div class="form-field"><label for="profile-name">Nome completo</label><input id="profile-name" name="name" value="${escapeHtml(state.user.name)}" required maxlength="80"></div><div class="form-field"><label for="profile-phone">Telefone</label><input id="profile-phone" name="phone" value="${escapeHtml(state.user.phone || '')}" inputmode="numeric"></div></div>
      <div class="form-field"><label for="profile-bio">Sobre você</label><textarea id="profile-bio" name="bio" maxlength="240" placeholder="Conte um pouco sobre seus gostos de leitura...">${escapeHtml(state.user.bio || '')}</textarea></div>
      <div class="form-field"><label for="profile-photo">Foto de perfil (opcional)</label><input type="file" id="profile-photo" name="photo" accept="image/png,image/jpeg,image/webp"><p class="form-hint">Imagem de até 5 MB.</p></div>
      <div style="display:flex;justify-content:flex-end"><button class="btn btn-primary" type="submit">Salvar alterações</button></div>
    </form>
  </section>
  <section class="panel panel-pad" style="margin-top:18px">
    <form id="password-form" class="form-stack"><div class="section-title"><div><h2>Alterar senha</h2><p>Use pelo menos 8 caracteres.</p></div></div>
      <div class="form-field"><label for="current-password">Senha atual</label><input id="current-password" name="currentPassword" type="password" autocomplete="current-password" required></div>
      <div class="form-grid"><div class="form-field"><label for="new-password">Nova senha</label><input id="new-password" name="newPassword" type="password" autocomplete="new-password" minlength="8" required></div><div class="form-field"><label for="confirm-new-password">Confirme a nova senha</label><input id="confirm-new-password" name="confirmNewPassword" type="password" autocomplete="new-password" required></div></div>
      <div data-feedback aria-live="polite"></div>
      <div style="display:flex;justify-content:flex-end"><button class="btn btn-primary" type="submit">Alterar senha</button></div>
    </form>
  </section>`;
}

async function renderAddresses() {
  const addresses = await API('/api/addresses');
  const cards = addresses.length ? `<div class="book-list">${addresses.map(address => `<article class="address-card"><div class="address-pin">⌖</div><div class="address-card-content"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h3>${escapeHtml(address.name)}</h3>${address.main ? '<span class="pill green">Principal</span>' : ''}</div><p>${escapeHtml(address.street)}, ${escapeHtml(address.number)}<br>${escapeHtml(address.city)} - ${escapeHtml(address.state)} · CEP ${escapeHtml(address.postalCode)}</p></div><div style="display:flex;gap:7px;flex-wrap:wrap">${!address.main ? `<button class="btn btn-secondary btn-small" type="button" data-action="main-address" data-id="${address.id}">Tornar principal</button>` : ''}<button class="btn btn-ghost btn-small" type="button" data-action="edit-address" data-id="${address.id}">Editar</button><button class="btn btn-danger btn-small" type="button" data-action="delete-address" data-id="${address.id}">Excluir</button></div></article>`).join('')}</div>` : emptyState('📍', 'Nenhum endereço cadastrado', 'Cadastre um endereço para facilitar a organização dos encontros de troca.');
  return `${pageHeading('Pontos de encontro', 'Meus endereços', 'Gerencie os locais que você usa para combinar a entrega dos livros.')}<div class="panel panel-pad" style="margin-bottom:18px"><div class="section-title"><div><h2>Adicionar endereço</h2><p>Você pode cadastrar mais de um e escolher o principal.</p></div></div><form id="address-form" class="form-stack"><div class="form-grid"><div class="form-field"><label for="address-name">Nome do endereço</label><input id="address-name" name="name" placeholder="Ex.: Minha casa" required></div><div class="form-field"><label for="address-street">Rua / avenida</label><input id="address-street" name="street" required></div><div class="form-field"><label for="address-number">Número</label><input id="address-number" name="number" required></div><div class="form-field"><label for="address-city">Cidade</label><input id="address-city" name="city" required></div><div class="form-field"><label for="address-state">Estado (UF)</label><input id="address-state" name="state" maxlength="2" placeholder="PR" required></div><div class="form-field"><label for="address-postal">CEP</label><input id="address-postal" name="postalCode" inputmode="numeric" placeholder="00000000" required></div></div><label style="display:flex;align-items:center;gap:9px;color:var(--muted);font-size:.88rem"><input type="checkbox" name="main"> Definir como endereço principal</label><div style="display:flex;justify-content:flex-end"><button class="btn btn-primary" type="submit">Salvar endereço</button></div></form></div><section class="panel panel-pad"><div class="section-title"><div><h2>Endereços salvos</h2><p>${addresses.length} ${addresses.length === 1 ? 'endereço cadastrado' : 'endereços cadastrados'}</p></div></div>${cards}</section>`;
}

async function renderAdmin() {
  const data = await API('/api/admin/overview');
  const stats = data.stats;
  const users = data.users.filter(user => user.role !== 'ADMINISTRADOR');
  const usersTable = users.length ? `<div class="table-wrap"><table><thead><tr><th>Usuário</th><th>E-mail</th><th>Cadastro</th><th>Status</th><th>Ação</th></tr></thead><tbody>${users.map(user => `<tr><td><strong>${escapeHtml(user.name)}</strong></td><td>${escapeHtml(user.email)}</td><td>${formatDate(user.createdAt)}</td><td><span class="pill ${user.status === 'ativo' ? 'green' : 'red'}">${escapeHtml(user.status)}</span></td><td><button class="btn btn-small ${user.status === 'ativo' ? 'btn-danger' : 'btn-secondary'}" type="button" data-action="admin-user-status" data-id="${user.id}" data-status="${user.status === 'ativo' ? 'inativo' : 'ativo'}">${user.status === 'ativo' ? 'Desativar' : 'Reativar'}</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('👥', 'Nenhum usuário cadastrado', 'Os novos cadastros aparecerão aqui.');
  const booksTable = data.books.length ? `<div class="table-wrap"><table><thead><tr><th>Livro</th><th>Dono (ID)</th><th>Status</th><th>Ação</th></tr></thead><tbody>${data.books.map(book => `<tr><td><strong>${escapeHtml(book.title)}</strong><br><small>${escapeHtml(book.author || '')}</small></td><td>#${book.ownerId}</td><td><span class="pill ${statusClass(book.status)}">${escapeHtml(labelStatus(book.status))}</span></td><td>${['ativo','inativo','banido'].includes(book.status) ? `<button class="btn btn-small btn-secondary" type="button" data-action="admin-book-status" data-id="${book.id}" data-status="${book.status === 'banido' ? 'ativo' : 'banido'}">${book.status === 'banido' ? 'Restaurar' : 'Remover'}</button>` : '—'}</td></tr>`).join('')}</tbody></table></div>` : emptyState('📚', 'Nenhum anúncio cadastrado', 'Os livros publicados aparecerão aqui.');
  const reports = data.reports.length ? `<div class="book-list">${data.reports.map(report => `<article class="book-row"><div class="book-row-info"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h3>Denúncia #${report.id}</h3><span class="pill ${report.status === 'aberta' ? 'yellow' : 'green'}">${escapeHtml(report.status)}</span></div><p>${escapeHtml(report.description)}</p><p style="margin-top:5px">Denunciante: ${escapeHtml(report.reporter?.name || 'Conta removida')} · Usuário denunciado: ${escapeHtml(report.reported?.name || 'Conta removida')}</p></div>${report.status === 'aberta' ? `<button class="btn btn-secondary btn-small" type="button" data-action="resolve-report" data-id="${report.id}">Resolver</button>` : ''}<button class="btn btn-danger btn-small" type="button" data-action="delete-report" data-id="${report.id}">Excluir</button></article>`).join('')}</div>` : emptyState('🛡️', 'Nenhuma denúncia registrada', 'Quando alguém enviar uma denúncia, ela aparecerá nesta área.');
  return `${pageHeading('Área restrita', 'Administração', 'Acompanhe a comunidade e modere anúncios e denúncias.')}<section class="admin-stats"><div class="admin-stat"><span>Usuários</span><strong>${stats.users}</strong></div><div class="admin-stat"><span>Anúncios ativos</span><strong>${stats.activeBooks}</strong></div><div class="admin-stat"><span>Trocas registradas</span><strong>${stats.exchanges}</strong></div><div class="admin-stat"><span>Livros cadastrados</span><strong>${stats.books}</strong></div><div class="admin-stat"><span>Propostas pendentes</span><strong>${stats.pendingExchanges}</strong></div><div class="admin-stat"><span>Denúncias abertas</span><strong>${stats.openReports}</strong></div></section><section class="panel panel-pad" style="margin-bottom:18px"><div class="section-title"><div><h2>Usuários</h2><p>Ative ou desative contas da plataforma.</p></div></div>${usersTable}</section><section class="panel panel-pad" style="margin-bottom:18px"><div class="section-title"><div><h2>Anúncios</h2><p>Modere os livros publicados pela comunidade.</p></div></div>${booksTable}</section><section class="panel panel-pad"><div class="section-title"><div><h2>Denúncias</h2><p>Analise relatos enviados pelos usuários.</p></div></div>${reports}</section>`;
}

async function renderPageContent(page) {
  switch (page) {
    case 'meus-livros': return renderMyBooks();
    case 'trocas': return renderExchanges();
    case 'perfil': return renderProfile();
    case 'enderecos': return renderAddresses();
    case 'admin': return renderAdmin();
    case 'inicio':
    default: return renderHome();
  }
}

async function render() {
  const hash = location.hash.replace(/^#/, '') || (state.user ? 'inicio' : 'login');
  state.page = hash;
  const publicPages = ['login', 'cadastro'];
  if (!state.user && !publicPages.includes(hash)) {
    location.hash = 'login';
    return authPage('login');
  }
  if (state.user && publicPages.includes(hash)) {
    location.hash = 'inicio';
    return;
  }
  if (!state.user) return authPage(hash);
  if (hash === 'admin' && state.user.role !== 'ADMINISTRADOR') {
    location.hash = 'inicio';
    return;
  }

  app.innerHTML = appShell(hash);
  try {
    const main = document.getElementById('main-content');
    main.innerHTML = await renderPageContent(hash);
  } catch (error) {
    const main = document.getElementById('main-content');
    if (main) main.innerHTML = emptyState('⚠️', 'Não foi possível carregar esta página', escapeHtml(error.message), '<button class="btn btn-secondary" type="button" data-action="reload-page">Tentar novamente</button>');
  }
}

function openBookForm(book = null) {
  const editing = Boolean(book);
  modal(`
    <div class="modal-head"><div><span class="section-kicker">Sua estante</span><h2>${editing ? 'Editar anúncio' : 'Anunciar um livro'}</h2><p>${editing ? 'Atualize os dados do livro.' : 'Compartilhe um livro com a comunidade.'}</p></div><button class="icon-btn" type="button" data-action="modal-close" aria-label="Fechar">×</button></div>
    <form id="book-form" class="form-stack">
      <input type="hidden" name="id" value="${editing ? book.id : ''}">
      <div class="form-field"><label for="book-title">Título do livro *</label><input id="book-title" name="title" value="${escapeHtml(book?.title || '')}" maxlength="80" required placeholder="Ex.: Dom Casmurro"></div>
      <div class="form-field"><label for="book-author">Autor</label><input id="book-author" name="author" value="${escapeHtml(book?.author || '')}" maxlength="80" placeholder="Nome do autor"></div>
      <div class="form-field"><label for="book-description">Descrição *</label><textarea id="book-description" name="description" maxlength="500" required placeholder="Fale sobre o livro, edição, detalhes ou o que procura em troca...">${escapeHtml(book?.description || '')}</textarea></div>
      <div class="form-field"><label for="book-condition">Estado de conservação *</label><select id="book-condition" name="condition" required><option value="">Selecione</option><option value="bom" ${book?.condition === 'bom' ? 'selected' : ''}>Ótimo estado</option><option value="medio" ${book?.condition === 'medio' ? 'selected' : ''}>Bom estado</option><option value="ruim" ${book?.condition === 'ruim' ? 'selected' : ''}>Precisa de cuidados</option></select></div>
      <div class="form-field"><label for="book-image">Foto da capa (opcional)</label><input id="book-image" name="image" type="file" accept="image/png,image/jpeg,image/webp"><span class="form-hint">PNG, JPG ou WEBP · até 5 MB.${editing ? ' Envie uma nova imagem para substituir a atual.' : ''}</span></div>
      ${editing && book.image ? `<label style="display:flex;align-items:center;gap:9px;color:var(--muted);font-size:.88rem"><input type="checkbox" name="removeImage"> Remover a capa atual</label>` : ''}
      <div id="book-feedback"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px"><button class="btn btn-ghost" type="button" data-action="modal-close">Cancelar</button><button class="btn btn-primary" type="submit">${editing ? 'Salvar alterações' : 'Publicar anúncio'}</button></div>
    </form>
  `);
}

async function openBookDetails(id) {
  try {
    const [data, myBooks] = await Promise.all([API(`/api/books/${id}`), API('/api/books?owner=me')]);
    const book = data.book;
    const ownBooks = myBooks.filter(item => item.status === 'ativo');
    const canRequest = data.canRequest && ownBooks.length > 0;
    modal(`
      <div class="modal-head"><div><span class="section-kicker">Detalhes do anúncio</span><h2>${escapeHtml(book.title)}</h2><p>${escapeHtml(book.author || 'Autor não informado')}</p></div><button class="icon-btn" type="button" data-action="modal-close">×</button></div>
      ${cover(book, 'modal-book-cover')}
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><span class="pill green">${escapeHtml(labelCondition(book.condition))}</span><span class="pill">Publicado em ${formatDate(book.createdAt)}</span></div>
      <p style="color:#61736a;line-height:1.7">${escapeHtml(book.description)}</p>
      <div class="profile-head" style="padding:13px;margin:15px 0"><img src="${escapeHtml(book.owner?.photo || '/assets/avatar-default.svg')}" alt=""><div><strong>${escapeHtml(book.owner?.name || 'Leitor BookSwap')}</strong><p>Proprietário do livro</p></div></div>
      ${data.canRequest ? (canRequest ? `<form id="exchange-form" class="form-stack"><input type="hidden" name="bookId" value="${book.id}"><div class="form-field"><label for="offered-book">Qual livro você oferece em troca?</label><select id="offered-book" name="offeredBookId" required><option value="">Escolha um dos seus livros</option>${ownBooks.map(item => `<option value="${item.id}">${escapeHtml(item.title)}</option>`).join('')}</select></div><div class="form-field"><label for="exchange-message">Mensagem (opcional)</label><textarea id="exchange-message" name="message" maxlength="300" placeholder="Conte por que gostaria de fazer essa troca..."></textarea></div><button class="btn btn-primary btn-wide" type="submit">Enviar proposta de troca</button></form>` : `<div class="form-success">Para solicitar este livro, primeiro anuncie um dos seus livros para oferecer em troca.</div><button class="btn btn-primary btn-wide" type="button" data-action="new-book" style="margin-top:12px">＋ Anunciar um livro</button>`) : `<p class="muted">Este é um dos seus anúncios ou o livro não está disponível para novas propostas.</p>`}
      ${book.owner?.id && Number(book.owner.id) !== Number(state.user.id) ? `<button class="btn btn-ghost btn-wide" type="button" data-action="report-user" data-user-id="${book.owner.id}" data-book-id="${book.id}" style="margin-top:12px">Denunciar anúncio ou usuário</button>` : ''}
    `, true);
  } catch (error) { toast(error.message, 'error'); }
}

function openAddressForm(address) {
  modal(`
    <div class="modal-head"><div><span class="section-kicker">Pontos de encontro</span><h2>Editar endereço</h2><p>Atualize os dados deste endereço.</p></div><button class="icon-btn" type="button" data-action="modal-close" aria-label="Fechar">×</button></div>
    <form id="address-edit-form" class="form-stack">
      <input type="hidden" name="addressId" value="${address.id}">
      <div class="form-grid">
        <div class="form-field"><label for="edit-address-name">Nome do endereço</label><input id="edit-address-name" name="name" value="${escapeHtml(address.name)}" required></div>
        <div class="form-field"><label for="edit-address-street">Rua / avenida</label><input id="edit-address-street" name="street" value="${escapeHtml(address.street)}" required></div>
        <div class="form-field"><label for="edit-address-number">Número</label><input id="edit-address-number" name="number" value="${escapeHtml(address.number)}" required></div>
        <div class="form-field"><label for="edit-address-city">Cidade</label><input id="edit-address-city" name="city" value="${escapeHtml(address.city)}" required></div>
        <div class="form-field"><label for="edit-address-state">Estado (UF)</label><input id="edit-address-state" name="state" value="${escapeHtml(address.state)}" maxlength="2" required></div>
        <div class="form-field"><label for="edit-address-postal">CEP</label><input id="edit-address-postal" name="postalCode" value="${escapeHtml(address.postalCode)}" inputmode="numeric" required></div>
      </div>
      <div data-feedback aria-live="polite"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px"><button class="btn btn-ghost" type="button" data-action="modal-close">Cancelar</button><button class="btn btn-primary" type="submit">Salvar alterações</button></div>
    </form>
  `);
}

function openReportForm(userId, bookId) {
  modal(`<div class="modal-head"><div><span class="section-kicker">Ajude a comunidade</span><h2>Enviar denúncia</h2><p>Descreva o que aconteceu. A equipe analisará o relato.</p></div><button class="icon-btn" type="button" data-action="modal-close">×</button></div><form id="report-form" class="form-stack"><input type="hidden" name="reportedUserId" value="${escapeHtml(userId)}"><input type="hidden" name="bookId" value="${escapeHtml(bookId || '')}"><div class="form-field"><label for="report-description">Descrição</label><textarea id="report-description" name="description" maxlength="500" required placeholder="Conte os detalhes da situação..."></textarea></div><button class="btn btn-primary btn-wide" type="submit">Enviar denúncia</button></form>`);
}

function openConfirmForm(id) {
  modal(`<div class="modal-head"><div><span class="section-kicker">Confirmação de entrega</span><h2>Confirmar troca</h2><p>Informe o código de seis dígitos combinado entre vocês.</p></div><button class="icon-btn" type="button" data-action="modal-close">×</button></div><form id="confirm-form" class="form-stack"><input type="hidden" name="id" value="${id}"><div class="form-field"><label for="confirm-code">Código de segurança</label><input id="confirm-code" name="code" inputmode="numeric" minlength="6" maxlength="6" placeholder="000000" required></div><button class="btn btn-primary btn-wide" type="submit">Confirmar entrega</button></form>`);
}

function fileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    if (file.size > 5 * 1024 * 1024) return reject(new Error('A imagem deve ter no máximo 5 MB.'));
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(file);
  });
}

async function onSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  // Atenção: não use `form.id`. Nos formulários que têm um <input name="id">
  // (book-form e confirm-form), `form.id` devolve esse input em vez do id do
  // formulário, nenhum `if` abaixo casa e o navegador faz um envio nativo
  // (recarrega a página sem salvar nada). getAttribute evita esse problema.
  const id = form.getAttribute('id');
  const values = Object.fromEntries(new FormData(form).entries());

  try {
    if (id === 'login-form') {
      event.preventDefault();
      const result = await API('/api/auth/login', { method: 'POST', body: { email: values.email, password: values.password } });
      state.user = result.user;
      location.hash = 'inicio';
      await render();
      toast(result.message);
      return;
    }
    if (id === 'register-form') {
      event.preventDefault();
      if (values.password !== values.confirmPassword) throw new Error('As senhas não coincidem.');
      const result = await API('/api/auth/register', { method: 'POST', body: { name: values.name, email: values.email, phone: values.phone, cpf: values.cpf, password: values.password } });
      state.user = result.user;
      location.hash = 'inicio';
      await render();
      toast(result.message);
      return;
    }
    if (id === 'book-form') {
      event.preventDefault();
      const file = form.querySelector('[name="image"]').files[0];
      const imageData = await fileAsDataUrl(file);
      const removeImage = Boolean(form.querySelector('[name="removeImage"]')?.checked);
      const payload = { title: values.title, author: values.author, description: values.description, condition: values.condition, imageData, removeImage };
      const result = values.id ? await API(`/api/books/${values.id}`, { method: 'PUT', body: payload }) : await API('/api/books', { method: 'POST', body: payload });
      closeModal();
      await render();
      toast(result.message);
      return;
    }
    if (id === 'exchange-form') {
      event.preventDefault();
      const result = await API('/api/exchanges', { method: 'POST', body: { bookId: values.bookId, offeredBookId: values.offeredBookId, message: values.message } });
      closeModal();
      state.exchangeTab = 'enviadas';
      location.hash = 'trocas';
      await render();
      toast(result.message);
      return;
    }
    if (id === 'profile-form') {
      event.preventDefault();
      const imageData = await fileAsDataUrl(form.querySelector('[name="photo"]').files[0]);
      const result = await API('/api/users/me', { method: 'PUT', body: { name: values.name, phone: values.phone, bio: values.bio, photoData: imageData } });
      state.user = result.user;
      await render();
      toast(result.message);
      return;
    }
    if (id === 'address-form') {
      event.preventDefault();
      const result = await API('/api/addresses', { method: 'POST', body: { ...values, main: form.querySelector('[name="main"]').checked } });
      await render();
      toast(result.message);
      return;
    }
    if (id === 'password-form') {
      event.preventDefault();
      if (values.newPassword !== values.confirmNewPassword) throw new Error('As novas senhas não coincidem.');
      const result = await API('/api/users/me/password', { method: 'PUT', body: { currentPassword: values.currentPassword, newPassword: values.newPassword } });
      form.reset();
      form.querySelector('[data-feedback]').innerHTML = '';
      toast(result.message);
      return;
    }
    if (id === 'address-edit-form') {
      event.preventDefault();
      const result = await API(`/api/addresses/${values.addressId}`, { method: 'PUT', body: { name: values.name, street: values.street, number: values.number, city: values.city, state: values.state, postalCode: values.postalCode } });
      closeModal();
      await render();
      toast(result.message);
      return;
    }
    if (id === 'confirm-form') {
      event.preventDefault();
      const result = await API(`/api/exchanges/${values.id}/confirm`, { method: 'POST', body: { code: values.code } });
      closeModal();
      await render();
      toast(result.message);
      return;
    }
    if (id === 'report-form') {
      event.preventDefault();
      const result = await API('/api/reports', { method: 'POST', body: values });
      closeModal();
      toast(result.message);
      return;
    }
    if (id === 'catalog-search-form') {
      event.preventDefault();
      state.catalogSearch = normalizeSearch(values.search);
      state.catalogCondition = values.condition || '';
      await render();
      return;
    }
    if (id === 'top-search-form') {
      event.preventDefault();
      state.catalogSearch = normalizeSearch(form.querySelector('input').value);
      state.catalogCondition = '';
      // Se já estiver em "Explorar", o hash não muda e a tela não recarregaria sozinha.
      if (location.hash === '#inicio') await render();
      else location.hash = 'inicio';
      return;
    }
  } catch (error) {
    const feedback = form.querySelector('#auth-feedback, #book-feedback, [data-feedback]');
    if (feedback) feedback.innerHTML = `<div class="form-error">${escapeHtml(error.message)}</div>`;
    else toast(error.message, 'error');
  }
}

function normalizeSearch(value) { return String(value || '').trim().slice(0, 120); }

async function onClick(event) {
  if (event.target.classList && event.target.classList.contains('modal-backdrop')) { closeModal(); return; }
  const nav = event.target.closest('[data-nav]');
  if (nav) {
    setPage(nav.dataset.nav);
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const id = button.dataset.id;
  try {
    if (action === 'logout') {
      await API('/api/auth/logout', { method: 'POST' });
      state.user = null;
      state.catalogSearch = '';
      location.hash = 'login';
      return;
    }
    if (action === 'modal-close') { closeModal(); return; }
    if (action === 'new-book') { openBookForm(); return; }
    if (action === 'open-book') { await openBookDetails(id); return; }
    if (action === 'edit-book') {
      const books = await API('/api/books?owner=me');
      const book = books.find(item => Number(item.id) === Number(id));
      if (!book) throw new Error('Anúncio não encontrado.');
      openBookForm(book);
      return;
    }
    if (action === 'delete-book') {
      if (!confirm('Tem certeza de que deseja excluir este anúncio?')) return;
      const result = await API(`/api/books/${id}`, { method: 'DELETE' });
      await render();
      toast(result.message);
      return;
    }
    if (action === 'toggle-book') {
      const result = await API(`/api/books/${id}/status`, { method: 'PATCH', body: { status: button.dataset.status } });
      await render();
      toast(result.message);
      return;
    }
    if (action === 'exchange-status') {
      const result = await API(`/api/exchanges/${id}/status`, { method: 'PATCH', body: { status: button.dataset.status } });
      await render();
      toast(result.message);
      return;
    }
    if (action === 'exchange-tab') {
      state.exchangeTab = button.dataset.tab;
      await render();
      return;
    }
    if (action === 'confirm-open') { openConfirmForm(id); return; }
    if (action === 'report-user') { openReportForm(button.dataset.userId, button.dataset.bookId); return; }
    if (action === 'delete-address') {
      if (!confirm('Excluir este endereço?')) return;
      const result = await API(`/api/addresses/${id}`, { method: 'DELETE' });
      await render();
      toast(result.message);
      return;
    }
    if (action === 'edit-address') {
      const addresses = await API('/api/addresses');
      const address = addresses.find(item => Number(item.id) === Number(id));
      if (!address) throw new Error('Endereço não encontrado.');
      openAddressForm(address);
      return;
    }
    if (action === 'main-address') {
      const addresses = await API('/api/addresses');
      const address = addresses.find(item => Number(item.id) === Number(id));
      if (!address) throw new Error('Endereço não encontrado.');
      const result = await API(`/api/addresses/${id}`, { method: 'PUT', body: { ...address, main: true } });
      await render();
      toast(result.message);
      return;
    }
    if (action === 'admin-user-status') {
      const result = await API(`/api/admin/users/${id}/status`, { method: 'PATCH', body: { status: button.dataset.status } });
      await render();
      toast(result.message);
      return;
    }
    if (action === 'admin-book-status') {
      const result = await API(`/api/admin/books/${id}/status`, { method: 'PATCH', body: { status: button.dataset.status } });
      await render();
      toast(result.message);
      return;
    }
    if (action === 'resolve-report') {
      const result = await API(`/api/admin/reports/${id}`, { method: 'PATCH', body: {} });
      await render();
      toast(result.message);
      return;
    }
    if (action === 'delete-report') {
      if (!confirm('Excluir esta denúncia?')) return;
      const result = await API(`/api/admin/reports/${id}`, { method: 'DELETE' });
      await render();
      toast(result.message);
      return;
    }
    if (action === 'reload-page') { await render(); return; }
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function boot() {
  app.addEventListener('click', onClick);
  app.addEventListener('submit', onSubmit);
  window.addEventListener('hashchange', render);
  try {
    const result = await API('/api/auth/me');
    state.user = result.user;
  } catch (_) {
    state.user = null;
  }
  if (!location.hash) location.hash = state.user ? 'inicio' : 'login';
  await render();
}

boot();
