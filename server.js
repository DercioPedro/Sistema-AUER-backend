const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const bcrypt = require('bcryptjs'); // NOVO
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

// --- Configuração do Banco de Dados SQLite ---
// Em produção (Render), usamos um caminho persistente.
const dbPath = process.env.DB_PATH || './database.sqlite';
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) console.error("Erro ao abrir o banco de dados:", err.message);
    else console.log("Conectado ao banco de dados SQLite.");
});

// Tabela de Reclamações
db.run(`
    CREATE TABLE IF NOT EXISTS reclamacoes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        codigo TEXT UNIQUE NOT NULL,
        categoria TEXT NOT NULL,
        local TEXT NOT NULL,
        assunto TEXT NOT NULL,
        descricao TEXT NOT NULL,
        data TEXT NOT NULL,
        estado TEXT DEFAULT 'Nova',
        resposta TEXT DEFAULT ''
    )
`);

// Tabela de Administradores (NOVO)
db.run(`
    CREATE TABLE IF NOT EXISTS admins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL
    )
`);

// Criar admin padrão se não existir (usando variável de ambiente)
const adminUser = 'admin';
const adminPass = process.env.ADMIN_PASSWORD || 'auer2026'; // Fallback para teste local

db.get(`SELECT * FROM admins WHERE username = ?`, [adminUser], (err, row) => {
    if (!row) {
        const hash = bcrypt.hashSync(adminPass, 10);
        db.run(`INSERT INTO admins (username, password_hash) VALUES (?, ?)`, [adminUser, hash], (err) => {
            if (err) console.error("Erro ao criar admin:", err.message);
            else console.log("Admin padrão criado.");
        });
    }
});

// --- Rotas da API ---

// Rota de Login (NOVO)
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: "Credenciais em falta." });

    db.get(`SELECT * FROM admins WHERE username = ?`, [username], (err, user) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!user) return res.status(401).json({ error: "Utilizador não encontrado." });

        // Verificar a senha com bcrypt
        bcrypt.compare(password, user.password_hash, (err, result) => {
            if (result) {
                // Em produção, deverias devolver um token JWT aqui.
                // Para simplificar, devolvemos um sucesso.
                res.json({ success: true, message: "Login efetuado." });
            } else {
                res.status(401).json({ error: "Palavra-passe incorreta." });
            }
        });
    });
});

// 1. Criar nova reclamação
app.post('/api/reclamacoes', (req, res) => {
    const { categoria, local, assunto, descricao } = req.body;
    const data = new Date().toISOString();
    const ano = new Date().getFullYear();
    const random = Math.floor(1000 + Math.random() * 9000);
    const codigo = `AUER-${ano}-${random}`;

    const query = `INSERT INTO reclamacoes (codigo, categoria, local, assunto, descricao, data) VALUES (?, ?, ?, ?, ?, ?)`;
    db.run(query, [codigo, categoria, local, assunto, descricao, data], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ id: this.lastID, codigo, mensagem: "Reclamação registada." });
    });
});

// 2. Consultar por código
app.get('/api/reclamacoes/:codigo', (req, res) => {
    db.get(`SELECT * FROM reclamacoes WHERE codigo = ?`, [req.params.codigo], (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!row) return res.status(404).json({ error: "Não encontrada." });
        res.json(row);
    });
});

// 3. Listar todas (Admin) - Nota: Deverias proteger isto com um token!
app.get('/api/admin/reclamacoes', (req, res) => {
    db.all(`SELECT * FROM reclamacoes ORDER BY data DESC`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// 4. Atualizar (Admin)
app.put('/api/admin/reclamacoes/:id', (req, res) => {
    const { estado, resposta } = req.body;
    db.run(`UPDATE reclamacoes SET estado = ?, resposta = ? WHERE id = ?`, [estado, resposta, req.params.id], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ mensagem: "Atualizada." });
    });
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor a correr na porta ${PORT}`);
});
