const express = require("express");
const fs = require("fs");
const path = require("path");
const cors = require("cors");
const { consumeInventory, getInventory, registerInventoryRoutes } = require("./inventory-routes");

const app = express();

app.use(express.json());
app.use(cors());

app.use(express.static(path.join(__dirname, "../frontend")));
registerInventoryRoutes(app, readDB, writeDB);

const DB_FILE = path.join(__dirname, "db.json");

function readDB() {
  if (!fs.existsSync(DB_FILE)) {
    return {
      usuarios: [],
      pacientes: [],
      triagens: [],
      consultas: []
    };
  }

  return JSON.parse(fs.readFileSync(DB_FILE));
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

function registrarChamadaTV(db, paciente, localTipo = "CONSULTÓRIO", localNumero = "01") {
  const chamada = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    paciente,
    localTipo,
    localNumero,
    createdAt: new Date()
  };
  const tv = db.tv || {};
  const historico = Array.isArray(tv.historico) ? tv.historico : [];

  tv.chamada = chamada;
  tv.historico = [chamada, ...historico].slice(0, 20);
  db.tv = tv;

  return chamada;
}

// LOGIN
app.post("/login", (req, res) => {
  const db = readDB();

  const user = db.usuarios.find(u =>
    u.usuario === req.body.usuario &&
    u.senha === req.body.senha
  );

  if (!user) {
    return res.status(401).json({
      erro: "Login inválido"
    });
  }

  res.json(user);
});

// USUÁRIOS
app.get("/usuarios", (req, res) => {
  const db = readDB();
  const usuarios = db.usuarios.map(({ senha, ...usuario }) => ({
    ...usuario,
    email: usuario.email || usuario.usuario
  }));

  res.json(usuarios);
});

app.post("/usuarios", (req, res) => {
  const nome = typeof req.body.nome === "string" ? req.body.nome.trim() : "";
  const email = typeof req.body.email === "string" ? req.body.email.trim() : "";
  const senha = typeof req.body.senha === "string" ? req.body.senha : "";
  const tipo = typeof req.body.tipo === "string" ? req.body.tipo.trim() : "";
  const tiposValidos = ["atendimento", "triagem", "medico"];

  if (!nome || !email || !senha || !tiposValidos.includes(tipo)) {
    return res.status(400).json({ erro: "Informe nome, e-mail, senha e um setor válido." });
  }

  const db = readDB();
  const usuarioExistente = db.usuarios.some(usuario =>
    (usuario.email || usuario.usuario || "").toLowerCase() === email.toLowerCase()
  );

  if (usuarioExistente) {
    return res.status(409).json({ erro: "Já existe um usuário cadastrado com este e-mail." });
  }

  const usuario = { nome, email, usuario: email, senha, tipo };
  db.usuarios.push(usuario);
  writeDB(db);

  const { senha: senhaSalva, ...usuarioPublico } = usuario;
  res.status(201).json(usuarioPublico);
});

// ATENDIMENTO
app.get("/atendimento", (req, res) => {
  const db = readDB();
  res.json(db.pacientes);
});

app.post("/atendimento", (req, res) => {
  const db = readDB();

  const paciente = {
    id: Date.now(),
    nome: req.body.nome,
    cpf: req.body.cpf,
    tipo: req.body.tipo,
    status: "triagem",
    createdAt: new Date()
  };

  db.pacientes.push(paciente);
  writeDB(db);

  res.json(paciente);
});

// TRIAGEM
app.post("/triagem", (req, res) => {
  const db = readDB();

  let risco = req.body.risco;

  if (req.body.temperatura >= 39) {
    risco = "vermelho";
  } else if (req.body.temperatura >= 38) {
    risco = "amarelo";
  } else if (!risco) {
    risco = "verde";
  }

  const triagem = {
    id: Date.now(),
    nome: req.body.nome,
    sintoma: req.body.sintoma,
    temperatura: req.body.temperatura,
    alergia: req.body.alergia,
    observacao: req.body.observacao,
    risco,
    status: "aguardando_medico",
    createdAt: new Date()
  };

  db.triagens.push(triagem);
  writeDB(db);

  res.json(triagem);
});

// LISTAR TRIAGENS
app.get("/triagens", (req, res) => {
  const db = readDB();
  res.json(db.triagens);
});

app.get("/lista-medicacoes", (req, res) => {
  const db = readDB();
  const medicamentos = getInventory(db)
    .filter(item => item.quantidade > 0)
    .map(({ nome, quantidade, unidade }) => ({ nome, quantidade, unidade }));

  res.json(medicamentos);
});

// CONSULTA
app.post("/consulta", (req, res) => {
  const db = readDB();
  const paciente = typeof req.body.paciente === "string" ? req.body.paciente.trim() : "";
  const medicacao = typeof req.body.medicacao === "string" ? req.body.medicacao.trim() : "";
  const quantidade = req.body.quantidade === undefined ? 1 : Number(req.body.quantidade);

  if (!paciente || !medicacao) {
    return res.status(400).json({ erro: "Informe o paciente e a medicação." });
  }

  if (!Number.isSafeInteger(quantidade) || quantidade <= 0) {
    return res.status(400).json({ erro: "Informe uma quantidade inteira maior que zero." });
  }

  const consumo = consumeInventory(db, medicacao, quantidade);
  if (consumo.erro) {
    return res.status(consumo.status).json({ erro: consumo.erro });
  }

  const consulta = {
    id: Date.now(),
    paciente,
    diagnostico: req.body.diagnostico,
    medicacao: consumo.medicamento.nome,
    quantidade,
    obs: req.body.obs,
    createdAt: new Date()
  };

  registrarChamadaTV(db, consulta.paciente);
  db.consultas.push(consulta);
  writeDB(db);

  res.json({ ...consulta, estoqueAtual: consumo.medicamento.quantidade });
});

// CHAMADAS NA TV
app.get("/tv/chamada", (req, res) => {
  const db = readDB();
  const tv = db.tv || {};

  res.json({
    chamada: tv.chamada || null,
    historico: tv.historico || []
  });
});

app.post("/tv", (req, res) => {
  const paciente = typeof req.body.nome === "string" ? req.body.nome.trim() : "";

  if (!paciente) {
    return res.status(400).json({ erro: "Informe o nome do paciente." });
  }

  const db = readDB();
  const chamada = registrarChamadaTV(db, paciente, "GUICHÊ", "01");
  writeDB(db);

  res.status(201).json({ chamada });
});

// MEDICAÇÕES
app.get("/medicacoes", (req, res) => {
  const db = readDB();
  res.json(db.consultas);
});

// START
app.listen(3000, () => {
  console.log("🏥 CliniVera rodando em http://localhost:3000");
});