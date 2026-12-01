const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const AUTH_SECRET = process.env.SESSION_SECRET || 'bookswap-dev-secret-change-this-before-deploy';
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(ROOT, 'uploads');

app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
// Cookie de autenticação assinado com HMAC. Não depende de session store nem
// guarda senha/token de usuário no localStorage.
function parseCookies(header = '') {
  const cookies = {};
  header.split(';').forEach(part => {
    const separator = part.indexOf('=');
    if (separator < 0) return;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    try { cookies[key] = decodeURIComponent(value); } catch (_) { cookies[key] = value; }
  });
  return cookies;
}

function signAuthPayload(payload) {
  return crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
}

function setAuthCookie(req, res, userId) {
  const expires = Math.floor(Date.now() / 1000) + (7 * 24 * 60 * 60);
  const payload = `${userId}.${expires}`;
  const token = `${payload}.${signAuthPayload(payload)}`;
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `bookswap_auth=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure}`);
}

function clearAuthCookie(req, res) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `bookswap_auth=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

app.use((req, res, next) => {
  const token = parseCookies(req.headers.cookie).bookswap_auth;
  if (token) {
    const parts = token.split('.');
    if (parts.length === 3) {
      const payload = `${parts[0]}.${parts[1]}`;
      const expected = signAuthPayload(payload);
      const receivedBuffer = Buffer.from(parts[2]);
      const expectedBuffer = Buffer.from(expected);
      const expires = Number(parts[1]);
      if (receivedBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(receivedBuffer, expectedBuffer) && Number.isFinite(expires) && expires > Date.now() / 1000) {
        req.authUserId = Number(parts[0]);
      }
    }
  }
  next();
});
app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(PUBLIC_DIR));

// -----------------------------------------------------------------------------
// Armazenamento JSON: cada coleção fica em seu próprio arquivo dentro de /data.
// As gravações são síncronas e atômicas (arquivo temporário + rename), evitando
// que duas requisições simultâneas sobrescrevam uma gravação pela metade.
// -----------------------------------------------------------------------------
const COLLECTIONS = ['users', 'books', 'exchanges', 'addresses', 'reports'];

function ensureStorage() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  for (const collection of COLLECTIONS) {
    const file = path.join(DATA_DIR, `${collection}.json`);
    if (!fs.existsSync(file)) fs.writeFileSync(file, '[]\n', 'utf8');
  }
}

function readData(collection) {
  if (!COLLECTIONS.includes(collection)) throw new Error('Coleção inválida.');
  const file = path.join(DATA_DIR, `${collection}.json`);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error(`Não foi possível ler ${collection}.json:`, error.message);
    throw new Error(`O arquivo data/${collection}.json está inválido. Corrija o JSON antes de continuar.`);
  }
}

function writeData(collection, data) {
  if (!COLLECTIONS.includes(collection)) throw new Error('Coleção inválida.');
  const file = path.join(DATA_DIR, `${collection}.json`);
  const tempFile = `${file}.tmp`;
  fs.writeFileSync(tempFile, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tempFile, file);
}

function nextId(items) {
  return items.reduce((largest, item) => Math.max(largest, Number(item.id) || 0), 0) + 1;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function checkPassword(password, stored) {
  if (!stored || !stored.salt || !stored.hash) return false;
  const candidate = crypto.scryptSync(password, stored.salt, 64);
  const original = Buffer.from(stored.hash, 'hex');
  return candidate.length === original.length && crypto.timingSafeEqual(candidate, original);
}

function publicUser(user) {
  if (!user) return null;
  const { password, cpf, ...safe } = user;
  return safe;
}

function findUserById(id) {
  return readData('users').find(user => Number(user.id) === Number(id)) || null;
}

function currentUser(req) {
  if (!req.authUserId) return null;
  const user = findUserById(req.authUserId);
  if (!user || user.status !== 'ativo') return null;
  return user;
}

function requireAuth(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ message: 'Entre na sua conta para continuar.' });
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  const user = currentUser(req);
  if (!user || user.role !== 'ADMINISTRADOR') {
    return res.status(403).json({ message: 'Acesso restrito à administração.' });
  }
  req.user = user;
  next();
}

function normalizeText(value, max = 255) {
  return String(value ?? '').trim().slice(0, max);
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function validCpf(value) {
  const cpf = String(value || '').replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(cpf[i]) * (10 - i);
  let digit = (sum * 10) % 11;
  if (digit === 10) digit = 0;
  if (digit !== Number(cpf[9])) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(cpf[i]) * (11 - i);
  digit = (sum * 10) % 11;
  if (digit === 10) digit = 0;
  return digit === Number(cpf[10]);
}

function saveImage(dataUrl) {
  if (!dataUrl) return null;
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!match) throw new Error('Envie uma imagem PNG, JPG ou WEBP válida.');
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 5 * 1024 * 1024) throw new Error('A imagem deve ter no máximo 5 MB.');
  const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
  const filename = `imagem_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${extension}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), buffer);
  return `/uploads/${filename}`;
}

function removeUploadedImage(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('/uploads/')) return;
  const filename = path.basename(imageUrl);
  const file = path.join(UPLOAD_DIR, filename);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

function makeCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function getBook(id) {
  return readData('books').find(book => Number(book.id) === Number(id)) || null;
}

// Cancela as propostas (pendentes ou aceitas) ligadas a um livro que saiu de
// circulação (excluído, pausado ou removido pela administração) e libera o
// outro livro da troca caso ele já estivesse reservado. Deve ser chamada DEPOIS
// de gravar a mudança do próprio livro, porque ela lê e grava os arquivos de novo.
function cancelExchangesForBook(bookId) {
  const exchanges = readData('exchanges');
  const books = readData('books');
  let exchangesChanged = false;
  let booksChanged = false;
  for (const exchange of exchanges) {
    if (!['pendente', 'aceita'].includes(exchange.status)) continue;
    const involved = [Number(exchange.bookId), Number(exchange.offeredBookId)];
    if (!involved.includes(Number(bookId))) continue;
    if (exchange.status === 'aceita') {
      for (const book of books) {
        if (involved.includes(Number(book.id)) && Number(book.id) !== Number(bookId) && book.status === 'reservado') {
          book.status = 'ativo';
          book.updatedAt = new Date().toISOString();
          booksChanged = true;
        }
      }
    }
    exchange.status = 'cancelada';
    exchange.updatedAt = new Date().toISOString();
    exchangesChanged = true;
  }
  if (booksChanged) writeData('books', books);
  if (exchangesChanged) writeData('exchanges', exchanges);
}

function decorateExchange(exchange, viewerId) {
  const users = readData('users');
  const books = readData('books');
  const owner = users.find(user => Number(user.id) === Number(exchange.ownerId));
  const requester = users.find(user => Number(user.id) === Number(exchange.requesterId));
  const requestedBook = books.find(book => Number(book.id) === Number(exchange.bookId));
  const offeredBook = books.find(book => Number(book.id) === Number(exchange.offeredBookId));
  // Com a proposta aceita, cada lado vê o endereço principal do outro para
  // combinar a entrega. Antes disso (ou depois de concluída/cancelada) não.
  let meetingAddress = null;
  if (exchange.status === 'aceita') {
    const otherId = Number(viewerId) === Number(exchange.ownerId) ? exchange.requesterId : exchange.ownerId;
    const list = readData('addresses').filter(item => Number(item.userId) === Number(otherId));
    const found = list.find(item => item.main) || list[0];
    if (found) meetingAddress = { name: found.name, street: found.street, number: found.number, city: found.city, state: found.state, postalCode: found.postalCode };
  }
  return {
    ...exchange,
    meetingAddress,
    // O código é mostrado somente para quem enviou a proposta, que deve
    // compartilhá-lo com o dono do anúncio solicitado.
    secretCode: Number(viewerId) === Number(exchange.requesterId) ? exchange.secretCode : null,
    owner: owner ? { id: owner.id, name: owner.name, photo: owner.photo } : null,
    requester: requester ? { id: requester.id, name: requester.name, photo: requester.photo } : null,
    requestedBook: requestedBook || null,
    offeredBook: offeredBook || null
  };
}

ensureStorage();

// Conta administrativa inicial para facilitar a primeira configuração.
// Altere ADMIN_EMAIL e ADMIN_PASSWORD nas variáveis de ambiente antes de publicar.
(function seedAdmin() {
  const users = readData('users');
  if (users.length > 0) return;
  const email = normalizeText(process.env.ADMIN_EMAIL || 'admin@bookswap.local', 255).toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'Admin123!';
  users.push({
    id: 1,
    name: 'Administração BookSwap',
    email,
    password: hashPassword(password),
    phone: '',
    cpf: '',
    bio: 'Conta administrativa da plataforma.',
    photo: null,
    role: 'ADMINISTRADOR',
    status: 'ativo',
    createdAt: new Date().toISOString()
  });
  writeData('users', users);
})();

// -----------------------------------------------------------------------------
// Autenticação e usuários
// -----------------------------------------------------------------------------
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', storage: 'json', timestamp: new Date().toISOString() });
});

app.get('/api/auth/me', (req, res) => {
  const user = currentUser(req);
  res.json({ user: publicUser(user) });
});

app.post('/api/auth/register', (req, res) => {
  try {
    const name = normalizeText(req.body.name, 80);
    const email = normalizeText(req.body.email, 255).toLowerCase();
    const password = String(req.body.password || '');
    const phone = String(req.body.phone || '').replace(/\D/g, '').slice(0, 15);
    const cpf = String(req.body.cpf || '').replace(/\D/g, '');

    if (!name || !email || !password || !phone || !cpf) {
      return res.status(400).json({ message: 'Preencha todos os campos obrigatórios.' });
    }
    if (!validEmail(email)) return res.status(400).json({ message: 'Informe um e-mail válido.' });
    if (password.length < 8) return res.status(400).json({ message: 'A senha precisa ter pelo menos 8 caracteres.' });
    if (phone.length < 10) return res.status(400).json({ message: 'Informe um telefone com DDD.' });
    if (!validCpf(cpf)) return res.status(400).json({ message: 'O CPF informado não é válido.' });

    const users = readData('users');
    if (users.some(user => user.email === email)) return res.status(409).json({ message: 'Este e-mail já está cadastrado.' });
    if (users.some(user => user.cpf === cpf)) return res.status(409).json({ message: 'Este CPF já está cadastrado.' });

    const user = {
      id: nextId(users), name, email, password: hashPassword(password), phone, cpf,
      bio: '', photo: null, role: 'USUARIO', status: 'ativo', createdAt: new Date().toISOString()
    };
    users.push(user);
    writeData('users', users);
    setAuthCookie(req, res, user.id);
    res.status(201).json({ message: 'Cadastro realizado com sucesso!', user: publicUser(user) });
  } catch (error) {
    console.error('Cadastro:', error);
    res.status(500).json({ message: error.message || 'Não foi possível concluir o cadastro.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const email = normalizeText(req.body.email, 255).toLowerCase();
  const password = String(req.body.password || '');
  if (!email || !password) return res.status(400).json({ message: 'Informe e-mail e senha.' });
  const user = readData('users').find(item => item.email === email);
  if (!user || !checkPassword(password, user.password)) return res.status(401).json({ message: 'E-mail ou senha incorretos.' });
  if (user.status !== 'ativo') return res.status(403).json({ message: 'Esta conta está inativa. Entre em contato com a administração.' });
  setAuthCookie(req, res, user.id);
  res.json({ message: 'Login realizado com sucesso!', user: publicUser(user) });
});

app.post('/api/auth/logout', (req, res) => {
  clearAuthCookie(req, res);
  res.json({ message: 'Você saiu da sua conta.' });
});

app.get('/api/users/:id', (req, res) => {
  const user = findUserById(req.params.id);
  if (!user || user.status !== 'ativo') return res.status(404).json({ message: 'Usuário não encontrado.' });
  const books = readData('books').filter(book => Number(book.ownerId) === Number(user.id) && book.status === 'ativo');
  res.json({ user: { id: user.id, name: user.name, bio: user.bio || '', photo: user.photo || null, createdAt: user.createdAt }, booksCount: books.length });
});

app.put('/api/users/me', requireAuth, (req, res) => {
  const users = readData('users');
  const index = users.findIndex(user => Number(user.id) === Number(req.user.id));
  if (index < 0) return res.status(404).json({ message: 'Usuário não encontrado.' });
  const name = normalizeText(req.body.name, 80);
  const phone = String(req.body.phone || '').replace(/\D/g, '').slice(0, 15);
  const bio = normalizeText(req.body.bio, 240);
  if (!name) return res.status(400).json({ message: 'O nome não pode ficar vazio.' });
  if (phone && phone.length < 10) return res.status(400).json({ message: 'Informe um telefone com DDD.' });
  users[index].name = name;
  users[index].phone = phone;
  users[index].bio = bio;
  if (req.body.photoData) {
    try {
      const oldPhoto = users[index].photo;
      users[index].photo = saveImage(req.body.photoData);
      removeUploadedImage(oldPhoto);
    } catch (error) {
      return res.status(400).json({ message: error.message || 'Não foi possível salvar a foto.' });
    }
  }
  writeData('users', users);
  res.json({ message: 'Perfil atualizado!', user: publicUser(users[index]) });
});

app.put('/api/users/me/password', requireAuth, (req, res) => {
  const currentPassword = String(req.body.currentPassword || '');
  const newPassword = String(req.body.newPassword || '');
  if (!checkPassword(currentPassword, req.user.password)) return res.status(400).json({ message: 'A senha atual está incorreta.' });
  if (newPassword.length < 8) return res.status(400).json({ message: 'A nova senha precisa ter pelo menos 8 caracteres.' });
  const users = readData('users');
  const user = users.find(item => Number(item.id) === Number(req.user.id));
  if (!user) return res.status(404).json({ message: 'Usuário não encontrado.' });
  user.password = hashPassword(newPassword);
  writeData('users', users);
  res.json({ message: 'Senha alterada com sucesso!' });
});

// -----------------------------------------------------------------------------
// Anúncios de livros
// -----------------------------------------------------------------------------
app.get('/api/books', (req, res) => {
  const user = currentUser(req);
  const search = normalizeText(req.query.search, 120).toLocaleLowerCase('pt-BR');
  const condition = normalizeText(req.query.condition, 20);
  const owner = req.query.owner === 'me' && user;
  let books = readData('books');

  const users = readData('users');
  if (owner) books = books.filter(book => Number(book.ownerId) === Number(user.id));
  else books = books.filter(book => book.status === 'ativo' && users.some(ownerUser => Number(ownerUser.id) === Number(book.ownerId) && ownerUser.status === 'ativo'));
  if (search) books = books.filter(book => `${book.title} ${book.author || ''} ${book.description || ''}`.toLocaleLowerCase('pt-BR').includes(search));
  if (condition) books = books.filter(book => book.condition === condition);
  books.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const result = books.map(book => {
    const ownerUser = users.find(item => Number(item.id) === Number(book.ownerId));
    return { ...book, owner: ownerUser ? { id: ownerUser.id, name: ownerUser.name, photo: ownerUser.photo } : null };
  });
  res.json(result);
});

app.get('/api/books/:id', (req, res) => {
  const book = getBook(req.params.id);
  if (!book || !['ativo', 'reservado'].includes(book.status)) return res.status(404).json({ message: 'Anúncio não encontrado.' });
  const owner = findUserById(book.ownerId);
  if (!owner || owner.status !== 'ativo') return res.status(404).json({ message: 'Anúncio não encontrado.' });
  res.json({
    book: { ...book, owner: owner ? { id: owner.id, name: owner.name, photo: owner.photo, bio: owner.bio } : null },
    canRequest: Boolean(currentUser(req) && Number(currentUser(req).id) !== Number(book.ownerId) && book.status === 'ativo')
  });
});

app.post('/api/books', requireAuth, (req, res) => {
  try {
    const title = normalizeText(req.body.title, 80);
    const author = normalizeText(req.body.author, 80);
    const description = normalizeText(req.body.description, 500);
    const condition = normalizeText(req.body.condition, 20);
    if (!title || !description || !['ruim', 'medio', 'bom'].includes(condition)) {
      return res.status(400).json({ message: 'Informe título, descrição e estado de conservação.' });
    }
    const books = readData('books');
    const book = {
      id: nextId(books), ownerId: req.user.id, title, author, description, condition,
      image: req.body.imageData ? saveImage(req.body.imageData) : null,
      status: 'ativo', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    books.push(book);
    writeData('books', books);
    res.status(201).json({ message: 'Livro anunciado com sucesso!', book });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Não foi possível criar o anúncio.' });
  }
});

app.put('/api/books/:id', requireAuth, (req, res) => {
  try {
    const books = readData('books');
    const index = books.findIndex(book => Number(book.id) === Number(req.params.id));
    if (index < 0) return res.status(404).json({ message: 'Anúncio não encontrado.' });
    if (Number(books[index].ownerId) !== Number(req.user.id) && req.user.role !== 'ADMINISTRADOR') {
      return res.status(403).json({ message: 'Você só pode editar seus próprios anúncios.' });
    }
    if (books[index].status === 'reservado' || books[index].status === 'trocado') {
      return res.status(409).json({ message: 'Este livro está envolvido em uma troca e não pode ser editado agora.' });
    }
    const title = normalizeText(req.body.title, 80);
    const author = normalizeText(req.body.author, 80);
    const description = normalizeText(req.body.description, 500);
    const condition = normalizeText(req.body.condition, 20);
    if (!title || !description || !['ruim', 'medio', 'bom'].includes(condition)) {
      return res.status(400).json({ message: 'Confira o título, a descrição e o estado de conservação.' });
    }
    const oldImage = books[index].image;
    books[index] = { ...books[index], title, author, description, condition, updatedAt: new Date().toISOString() };
    if (req.body.imageData) {
      books[index].image = saveImage(req.body.imageData);
      removeUploadedImage(oldImage);
    } else if (req.body.removeImage === true) {
      removeUploadedImage(oldImage);
      books[index].image = null;
    }
    writeData('books', books);
    res.json({ message: 'Anúncio atualizado!', book: books[index] });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Não foi possível atualizar o anúncio.' });
  }
});

app.patch('/api/books/:id/status', requireAuth, (req, res) => {
  const books = readData('books');
  const book = books.find(item => Number(item.id) === Number(req.params.id));
  if (!book) return res.status(404).json({ message: 'Anúncio não encontrado.' });
  if (Number(book.ownerId) !== Number(req.user.id) && req.user.role !== 'ADMINISTRADOR') return res.status(403).json({ message: 'Ação não permitida.' });
  const isAdmin = req.user.role === 'ADMINISTRADOR';
  const status = normalizeText(req.body.status, 20);
  // Quem não é administrador só pode pausar/reativar; "banido" é decisão da administração.
  if (!(isAdmin ? ['ativo', 'inativo', 'banido'] : ['ativo', 'inativo']).includes(status)) return res.status(400).json({ message: 'Status inválido.' });
  if (book.status === 'banido' && !isAdmin) return res.status(403).json({ message: 'Este anúncio foi removido pela administração.' });
  if (book.status === 'reservado' || book.status === 'trocado') return res.status(409).json({ message: 'Este livro já está envolvido em uma troca.' });
  book.status = status;
  book.updatedAt = new Date().toISOString();
  writeData('books', books);
  if (status !== 'ativo') cancelExchangesForBook(book.id);
  res.json({ message: 'Status do anúncio atualizado.', book });
});

app.delete('/api/books/:id', requireAuth, (req, res) => {
  const books = readData('books');
  const index = books.findIndex(book => Number(book.id) === Number(req.params.id));
  if (index < 0) return res.status(404).json({ message: 'Anúncio não encontrado.' });
  if (Number(books[index].ownerId) !== Number(req.user.id) && req.user.role !== 'ADMINISTRADOR') return res.status(403).json({ message: 'Você só pode excluir seus próprios anúncios.' });
  if (books[index].status === 'reservado') return res.status(409).json({ message: 'Não é possível excluir um livro com troca em andamento.' });
  const removedId = books[index].id;
  removeUploadedImage(books[index].image);
  books.splice(index, 1);
  writeData('books', books);
  cancelExchangesForBook(removedId);
  res.json({ message: 'Anúncio excluído.' });
});

// -----------------------------------------------------------------------------
// Trocas: a pessoa oferece um de seus livros por outro anúncio.
// O dono do anúncio solicitado aceita/recusa. Depois, ele valida o código
// de segurança enviado pela outra pessoa para efetivar a transferência dos livros.
// -----------------------------------------------------------------------------
app.get('/api/exchanges', requireAuth, (req, res) => {
  const exchanges = readData('exchanges').filter(exchange =>
    Number(exchange.ownerId) === Number(req.user.id) || Number(exchange.requesterId) === Number(req.user.id)
  );
  exchanges.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(exchanges.map(exchange => decorateExchange(exchange, req.user.id)));
});

app.post('/api/exchanges', requireAuth, (req, res) => {
  const bookId = Number(req.body.bookId);
  const offeredBookId = Number(req.body.offeredBookId);
  const message = normalizeText(req.body.message, 300);
  const books = readData('books');
  const requestedBook = books.find(book => Number(book.id) === bookId);
  const offeredBook = books.find(book => Number(book.id) === offeredBookId);
  if (!requestedBook || requestedBook.status !== 'ativo') return res.status(404).json({ message: 'Este livro não está mais disponível.' });
  if (!offeredBook || Number(offeredBook.ownerId) !== Number(req.user.id) || offeredBook.status !== 'ativo') {
    return res.status(400).json({ message: 'Escolha um dos seus livros ativos para oferecer.' });
  }
  if (Number(requestedBook.ownerId) === Number(req.user.id)) return res.status(400).json({ message: 'Você não pode solicitar seu próprio anúncio.' });
  const exchanges = readData('exchanges');
  const duplicate = exchanges.some(item => Number(item.bookId) === bookId && Number(item.requesterId) === Number(req.user.id) && ['pendente', 'aceita'].includes(item.status));
  if (duplicate) return res.status(409).json({ message: 'Você já tem uma solicitação em andamento para este livro.' });
  const exchange = {
    id: nextId(exchanges), bookId, offeredBookId, ownerId: requestedBook.ownerId,
    requesterId: req.user.id, message, status: 'pendente', secretCode: makeCode(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  };
  exchanges.push(exchange);
  writeData('exchanges', exchanges);
  res.status(201).json({ message: 'Proposta de troca enviada!', exchange: decorateExchange(exchange, req.user.id) });
});

app.patch('/api/exchanges/:id/status', requireAuth, (req, res) => {
  const exchanges = readData('exchanges');
  const exchange = exchanges.find(item => Number(item.id) === Number(req.params.id));
  if (!exchange) return res.status(404).json({ message: 'Solicitação não encontrada.' });
  const action = normalizeText(req.body.status, 20);
  if (action === 'aceita' || action === 'recusada') {
    if (Number(exchange.ownerId) !== Number(req.user.id)) return res.status(403).json({ message: 'Somente o dono do anúncio pode responder à proposta.' });
    if (exchange.status !== 'pendente') return res.status(409).json({ message: 'Esta proposta já foi respondida.' });
    if (action === 'aceita') {
      const books = readData('books');
      const requestedBook = books.find(book => Number(book.id) === Number(exchange.bookId));
      const offeredBook = books.find(book => Number(book.id) === Number(exchange.offeredBookId));
      if (!requestedBook || !offeredBook || requestedBook.status !== 'ativo' || offeredBook.status !== 'ativo') {
        return res.status(409).json({ message: 'Um dos livros não está mais disponível.' });
      }
      requestedBook.status = 'reservado';
      offeredBook.status = 'reservado';
      writeData('books', books);
    }
    exchange.status = action;
  } else if (action === 'cancelada') {
    const participant = [Number(exchange.ownerId), Number(exchange.requesterId)].includes(Number(req.user.id));
    if (!participant) return res.status(403).json({ message: 'Você não participa desta proposta.' });
    if (!['pendente', 'aceita'].includes(exchange.status)) return res.status(409).json({ message: 'Esta proposta não pode mais ser cancelada.' });
    if (exchange.status === 'aceita') {
      const books = readData('books');
      for (const book of books) {
        if ([Number(exchange.bookId), Number(exchange.offeredBookId)].includes(Number(book.id)) && book.status === 'reservado') book.status = 'ativo';
      }
      writeData('books', books);
    }
    exchange.status = 'cancelada';
  } else {
    return res.status(400).json({ message: 'Ação inválida.' });
  }
  exchange.updatedAt = new Date().toISOString();
  writeData('exchanges', exchanges);
  res.json({ message: 'Solicitação atualizada.', exchange: decorateExchange(exchange, req.user.id) });
});

app.post('/api/exchanges/:id/confirm', requireAuth, (req, res) => {
  const exchanges = readData('exchanges');
  const exchange = exchanges.find(item => Number(item.id) === Number(req.params.id));
  if (!exchange) return res.status(404).json({ message: 'Troca não encontrada.' });
  if (exchange.status !== 'aceita') return res.status(409).json({ message: 'A proposta precisa ser aceita antes da confirmação.' });
  if (Number(exchange.ownerId) !== Number(req.user.id)) {
    return res.status(403).json({ message: 'Somente o dono do livro solicitado pode confirmar o código.' });
  }
  if (String(req.body.code || '') !== String(exchange.secretCode || '')) {
    return res.status(400).json({ message: 'Código de segurança incorreto.' });
  }

  // Segue a regra da aplicação original: ao validar o código, os dois livros
  // trocam de proprietário. Ambos continuam disponíveis para novos anúncios.
  const books = readData('books');
  const requestedBook = books.find(book => Number(book.id) === Number(exchange.bookId));
  const offeredBook = books.find(book => Number(book.id) === Number(exchange.offeredBookId));
  if (!requestedBook || !offeredBook) return res.status(404).json({ message: 'Um dos anúncios não foi encontrado.' });
  if (Number(requestedBook.ownerId) !== Number(exchange.ownerId) || Number(offeredBook.ownerId) !== Number(exchange.requesterId)) {
    return res.status(409).json({ message: 'A propriedade de um dos livros mudou desde o envio da proposta.' });
  }
  if (requestedBook.status !== 'reservado' || offeredBook.status !== 'reservado') {
    return res.status(409).json({ message: 'Os dois livros não estão mais reservados para esta troca.' });
  }

  requestedBook.ownerId = exchange.requesterId;
  offeredBook.ownerId = exchange.ownerId;
  requestedBook.status = 'ativo';
  offeredBook.status = 'ativo';
  requestedBook.updatedAt = new Date().toISOString();
  offeredBook.updatedAt = new Date().toISOString();
  writeData('books', books);

  exchange.status = 'concluida';
  exchange.secretCode = null;
  exchange.updatedAt = new Date().toISOString();
  writeData('exchanges', exchanges);
  res.json({ message: 'Código validado! Os livros foram trocados entre as estantes.', exchange: decorateExchange(exchange, req.user.id) });
});

// -----------------------------------------------------------------------------
// Endereços do usuário
// -----------------------------------------------------------------------------
app.get('/api/addresses', requireAuth, (req, res) => {
  const addresses = readData('addresses').filter(item => Number(item.userId) === Number(req.user.id));
  res.json(addresses.sort((a, b) => Number(b.main) - Number(a.main)));
});

app.post('/api/addresses', requireAuth, (req, res) => {
  const name = normalizeText(req.body.name, 80);
  const street = normalizeText(req.body.street, 100);
  const number = normalizeText(req.body.number, 15);
  const city = normalizeText(req.body.city, 60);
  const state = normalizeText(req.body.state, 2).toUpperCase();
  const postalCode = String(req.body.postalCode || '').replace(/\D/g, '').slice(0, 8);
  if (!name || !street || !number || !city || state.length !== 2 || postalCode.length !== 8) {
    return res.status(400).json({ message: 'Preencha nome, rua, número, cidade, estado e CEP válido.' });
  }
  const addresses = readData('addresses');
  const main = Boolean(req.body.main) || !addresses.some(item => Number(item.userId) === Number(req.user.id));
  if (main) addresses.forEach(item => { if (Number(item.userId) === Number(req.user.id)) item.main = false; });
  const address = { id: nextId(addresses), userId: req.user.id, name, street, number, city, state, postalCode, main, createdAt: new Date().toISOString() };
  addresses.push(address);
  writeData('addresses', addresses);
  res.status(201).json({ message: 'Endereço salvo!', address });
});

app.put('/api/addresses/:id', requireAuth, (req, res) => {
  const addresses = readData('addresses');
  const address = addresses.find(item => Number(item.id) === Number(req.params.id) && Number(item.userId) === Number(req.user.id));
  if (!address) return res.status(404).json({ message: 'Endereço não encontrado.' });
  const fields = ['name', 'street', 'number', 'city'];
  for (const field of fields) address[field] = normalizeText(req.body[field] ?? address[field], field === 'street' ? 100 : 80);
  address.state = normalizeText(req.body.state ?? address.state, 2).toUpperCase();
  address.postalCode = String(req.body.postalCode ?? address.postalCode).replace(/\D/g, '').slice(0, 8);
  if (!address.name || !address.street || !address.number || !address.city || address.state.length !== 2 || address.postalCode.length !== 8) {
    return res.status(400).json({ message: 'Confira os dados do endereço.' });
  }
  if (req.body.main) addresses.forEach(item => { if (Number(item.userId) === Number(req.user.id)) item.main = Number(item.id) === Number(address.id); });
  writeData('addresses', addresses);
  res.json({ message: 'Endereço atualizado!', address });
});

app.delete('/api/addresses/:id', requireAuth, (req, res) => {
  const addresses = readData('addresses');
  const index = addresses.findIndex(item => Number(item.id) === Number(req.params.id) && Number(item.userId) === Number(req.user.id));
  if (index < 0) return res.status(404).json({ message: 'Endereço não encontrado.' });
  addresses.splice(index, 1);
  if (addresses.length && !addresses.some(item => Number(item.userId) === Number(req.user.id) && item.main)) {
    const first = addresses.find(item => Number(item.userId) === Number(req.user.id));
    if (first) first.main = true;
  }
  writeData('addresses', addresses);
  res.json({ message: 'Endereço removido.' });
});

// -----------------------------------------------------------------------------
// Denúncias e painel administrativo
// -----------------------------------------------------------------------------
app.post('/api/reports', requireAuth, (req, res) => {
  const description = normalizeText(req.body.description, 500);
  const reportedUserId = Number(req.body.reportedUserId);
  const bookId = req.body.bookId ? Number(req.body.bookId) : null;
  if (!description || !reportedUserId || reportedUserId === Number(req.user.id)) return res.status(400).json({ message: 'Descreva o problema e informe um usuário válido.' });
  if (!findUserById(reportedUserId)) return res.status(404).json({ message: 'Usuário denunciado não encontrado.' });
  const reports = readData('reports');
  const report = { id: nextId(reports), description, bookId, reportedUserId, reporterId: req.user.id, status: 'aberta', createdAt: new Date().toISOString() };
  reports.push(report);
  writeData('reports', reports);
  res.status(201).json({ message: 'Denúncia enviada para análise.' });
});

app.get('/api/admin/overview', requireAdmin, (req, res) => {
  const users = readData('users');
  const books = readData('books');
  const exchanges = readData('exchanges');
  const reports = readData('reports');
  res.json({
    stats: {
      users: users.filter(user => user.role !== 'ADMINISTRADOR').length,
      books: books.length,
      activeBooks: books.filter(book => book.status === 'ativo').length,
      exchanges: exchanges.length,
      pendingExchanges: exchanges.filter(item => item.status === 'pendente').length,
      openReports: reports.filter(item => item.status === 'aberta').length
    },
    users: users.map(user => ({ ...publicUser(user), cpf: undefined })),
    books,
    reports: reports.map(report => ({
      ...report,
      reporter: publicUser(users.find(user => Number(user.id) === Number(report.reporterId))),
      reported: publicUser(users.find(user => Number(user.id) === Number(report.reportedUserId)))
    }))
  });
});

app.patch('/api/admin/users/:id/status', requireAdmin, (req, res) => {
  const users = readData('users');
  const user = users.find(item => Number(item.id) === Number(req.params.id));
  if (!user) return res.status(404).json({ message: 'Usuário não encontrado.' });
  if (Number(user.id) === Number(req.user.id)) return res.status(400).json({ message: 'Você não pode desativar sua própria conta.' });
  if (user.role === 'ADMINISTRADOR') return res.status(403).json({ message: 'Não é possível alterar outra conta administrativa por aqui.' });
  const status = normalizeText(req.body.status, 20);
  if (!['ativo', 'inativo'].includes(status)) return res.status(400).json({ message: 'Status inválido.' });
  user.status = status;
  writeData('users', users);
  res.json({ message: 'Status do usuário atualizado.' });
});

app.patch('/api/admin/books/:id/status', requireAdmin, (req, res) => {
  const books = readData('books');
  const book = books.find(item => Number(item.id) === Number(req.params.id));
  if (!book) return res.status(404).json({ message: 'Livro não encontrado.' });
  const status = normalizeText(req.body.status, 20);
  if (!['ativo', 'inativo', 'banido'].includes(status)) return res.status(400).json({ message: 'Status inválido.' });
  book.status = status;
  writeData('books', books);
  if (status !== 'ativo') cancelExchangesForBook(book.id);
  res.json({ message: 'Anúncio atualizado.' });
});

app.patch('/api/admin/reports/:id', requireAdmin, (req, res) => {
  const reports = readData('reports');
  const report = reports.find(item => Number(item.id) === Number(req.params.id));
  if (!report) return res.status(404).json({ message: 'Denúncia não encontrada.' });
  report.status = 'resolvida';
  report.resolvedAt = new Date().toISOString();
  writeData('reports', reports);
  res.json({ message: 'Denúncia marcada como resolvida.' });
});

app.delete('/api/admin/reports/:id', requireAdmin, (req, res) => {
  const reports = readData('reports');
  const index = reports.findIndex(item => Number(item.id) === Number(req.params.id));
  if (index < 0) return res.status(404).json({ message: 'Denúncia não encontrada.' });
  reports.splice(index, 1);
  writeData('reports', reports);
  res.json({ message: 'Denúncia removida.' });
});

// Respostas consistentes para erros inesperados.
app.use((error, req, res, next) => {
  console.error('Erro não tratado:', error);
  if (res.headersSent) return next(error);
  res.status(500).json({ message: 'Ocorreu um erro interno. Tente novamente.' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`BookSwap rodando na porta ${PORT}`);
  console.log('Armazenamento ativo: arquivos JSON em /data');
});
