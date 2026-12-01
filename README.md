# BookSwap — versão Node.js + JSON

Esta versão transforma o projeto PHP/MySQL em uma aplicação para rodar no Replit usando o mesmo fluxo de desenvolvimento do Buzzle: um servidor Express (`index.js`), arquivos estáticos em `public/`, rotas HTTP e requisições `fetch()` enviando e recebendo JSON.

A persistência foi trocada por arquivos `.json`. Não precisa instalar MySQL, XAMPP, Docker ou SQLite.

## Rodar no Replit

1. Crie um Repl Node.js e envie os arquivos desta pasta (ou importe o ZIP).
2. No Shell, execute:

   ```bash
   npm install
   ```

3. Clique em **Run**. O comando configurado é `npm start`.
4. O Replit disponibilizará o endereço da aplicação na porta `3000` (o servidor também respeita `process.env.PORT`).

Também funciona localmente:

```bash
npm install
npm start
```

Abra `http://localhost:3000`.

## Primeiro acesso administrativo

Na primeira execução, quando `data/users.json` estiver vazio, o sistema cria uma conta administrativa:

- E-mail: `admin@bookswap.local`
- Senha: `Admin123!`

**Troque essas credenciais antes de publicar o projeto.** Você pode definir `ADMIN_EMAIL`, `ADMIN_PASSWORD` e `SESSION_SECRET` nas Secrets / variáveis de ambiente do Replit. A conta inicial só é criada quando não há nenhum usuário no arquivo `data/users.json`.

## Estrutura

```text
BookSwap-JSON/
├── index.js                 # Express, rotas e regras do sistema
├── package.json
├── .replit                  # Comando Run do Replit
├── public/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── assets/               # Logo e avatar padrão
├── data/
│   ├── users.json            # Usuários
│   ├── books.json            # Anúncios
│   ├── exchanges.json        # Propostas e trocas
│   ├── addresses.json        # Endereços
│   └── reports.json          # Denúncias
└── uploads/                  # Imagens enviadas pelo site
```

## Funcionalidades implementadas

- Cadastro com nome, e-mail, telefone, CPF e senha; validação de e-mail, CPF e confirmação de senha no frontend.
- Login, logout e cookie de autenticação `httpOnly` assinado com HMAC.
- Senhas armazenadas com hash `scrypt` (não são gravadas em texto puro).
- Catálogo público de livros com busca por título, autor e descrição, além de filtro por conservação.
- Cadastro, edição, pausa, reativação e exclusão dos próprios anúncios.
- Upload opcional de capa (PNG, JPG ou WEBP, até 5 MB).
- Propostas de troca: um usuário escolhe um de seus anúncios para oferecer por outro livro.
- Aceite/recusa de proposta e código de segurança de seis dígitos: quem enviou a proposta compartilha o código e o dono do anúncio solicitado valida esse código para efetivar a transferência dos dois livros.
- Perfil do usuário, biografia, foto e alteração de senha.
- Cadastro, edição e exclusão de endereços. Quando uma proposta é aceita, cada pessoa passa a ver o endereço principal da outra para combinar a entrega.
- Propostas ligadas a um livro que foi excluído, pausado ou removido pela administração são canceladas automaticamente.
- Ao trocar ou remover a capa de um livro, a imagem antiga é apagada de `uploads/`.
- Denúncias e painel de administração para usuários, anúncios e denúncias.

## API principal

| Método | Rota | Uso |
|---|---|---|
| GET | `/api/health` | Estado do servidor e do armazenamento |
| GET | `/api/auth/me` | Usuário autenticado pelo cookie atual |
| POST | `/api/auth/register` | Cadastro |
| POST | `/api/auth/login` | Login |
| POST | `/api/auth/logout` | Logout |
| PUT | `/api/users/me/password` | Alterar a própria senha |
| GET | `/api/books` | Catálogo (`search`, `condition`, `owner=me`) |
| GET | `/api/books/:id` | Detalhes de um anúncio |
| POST | `/api/books` | Criar anúncio (autenticado) |
| PUT | `/api/books/:id` | Editar anúncio próprio |
| PATCH | `/api/books/:id/status` | Pausar/reativar anúncio próprio |
| DELETE | `/api/books/:id` | Excluir anúncio próprio |
| GET | `/api/exchanges` | Trocas enviadas e recebidas |
| POST | `/api/exchanges` | Enviar proposta de troca |
| PATCH | `/api/exchanges/:id/status` | Aceitar, recusar ou cancelar proposta |
| POST | `/api/exchanges/:id/confirm` | Confirmar entrega com código |
| GET/POST | `/api/addresses` | Listar/cadastrar endereços |
| PUT/DELETE | `/api/addresses/:id` | Editar/excluir endereço |
| POST | `/api/reports` | Enviar denúncia |
| GET | `/api/admin/overview` | Dados do painel administrativo |

## Como os dados são salvos

Cada coleção fica em um arquivo dentro de `data/`. O servidor lê o JSON, aplica a alteração e grava um arquivo temporário antes de substituir o arquivo principal. Isso reduz o risco de deixar um JSON parcialmente escrito se o processo for interrompido durante a gravação.

As imagens enviadas são salvas em `uploads/`; os arquivos JSON guardam apenas o caminho da imagem.

> **Observação:** este armazenamento em JSON é adequado para projeto acadêmico, protótipo e execução em um único processo no Replit. Para muitos usuários ou várias instâncias simultâneas, o ideal é migrar para um banco de dados. A autenticação usa um cookie assinado com `httpOnly` e HMAC, sem guardar tokens no `localStorage`. O cookie continua válido até expirar ou o usuário sair da conta.
