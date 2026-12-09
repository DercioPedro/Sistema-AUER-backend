const express = require('express');
const { Pool } = require('pg'); // NOVO: Driver do PostgreSQL
const cors = require('cors');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

// --- Configuração do Banco de Dados PostgreSQL ---
// O Render vai fornecer o DATABASE_URL nas variáveis de ambiente.
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false // Necessário para o Render
});

// Função para inicializar as tabelas
async function initDB() {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS reclamacoes (
                id SERIAL PRIMARY KEY,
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

        await pool.query(`
            CREATE TABLE IF NOT EXISTS admins (
                id SERIAL PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL
            )
        `);

        // Criar admin padrão se não existir
        const adminUser = 'admin';
        const adminPass = process.env.ADMIN_PASSWORD || 'auer2026';
        
        const res = await pool.query('SELECT * FROM admins WHERE username = $1', [adminUser]);
        if (res.rows.length === 0) {
            const hash = bcrypt.hashSync(adminPass, 10);
            await pool.query('INSERT INTO admins (username, password_hash) VALUES ($1, $2)', [adminUser, hash]);
            console.log("Admin padrão criado com sucesso.");
        }
        console.log("Base de dados PostgreSQL inicializada.");
    } catch (err) {
        console.error("Erro ao inicializar a base de dados:", err);
    }
}

initDB();

// --- Rotas da API ---

// Rota de Login
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: "Credenciais em falta." });

    try {
        const userResult = await pool.query('SELECT * FROM admins WHERE username = $1', [username]);
        if (userResult.rows.length === 0) {
            return res.status(401).json({ error: "Utilizador não encontrado." });
        }

        const user = userResult.rows[0];
        const validPass = await bcrypt.compare(password, user.password_hash);
        
        if (validPass) {
            res.json({ success: true, message: "Login efetuado." });
        } else {
            res.status(401).json({ error: "Palavra-passe incorreta." });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 1. Criar nova reclamação
app.post('/api/reclamacoes', async (req, res) => {
    const { categoria, local, assunto, descricao } = req.body;
    const data = new Date().toISOString();
    const ano = new Date().getFullYear();
    const random = Math.floor(1000 + Math.random() * 9000);
    const codigo = `AUER-${ano}-${random}`;

    try {
        const query = `INSERT INTO reclamacoes (codigo, categoria, local, assunto, descricao, data) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`;
        const result = await pool.query(query, [codigo, categoria, local, assunto, descricao, data]);
        res.status(201).json({ id: result.rows[0].id, codigo, mensagem: "Reclamação registada." });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2. Consultar por código
app.get('/api/reclamacoes/:codigo', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM reclamacoes WHERE codigo = $1', [req.params.codigo]);
        if (result.rows.length === 0) return res.status(404).json({ error: "Não encontrada." });
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 3. Listar todas (Admin)
app.get('/api/admin/reclamacoes', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM reclamacoes ORDER BY data DESC');
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 4. Atualizar (Admin)
app.put('/api/admin/reclamacoes/:id', async (req, res) => {
    const { estado, resposta } = req.body;
    try {
        await pool.query('UPDATE reclamacoes SET estado = $1, resposta = $2 WHERE id = $3', [estado, resposta, req.params.id]);
        res.json({ mensagem: "Atualizada." });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 5. Apagar reclamação (Admin)
app.delete('/api/admin/reclamacoes/:id', async (req, res) => {
    try {
        const result = await pool.query('DELETE FROM reclamacoes WHERE id = $1 RETURNING *', [req.params.id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ error: "Reclamação não encontrada." });
        }
        res.json({ mensagem: "Reclamação apagada com sucesso." });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Iniciar o servidor
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor a correr na porta ${PORT}`);
});
