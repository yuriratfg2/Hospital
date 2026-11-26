function getInventory(db) {
  if (!Array.isArray(db.estoque)) {
    db.estoque = [];
  }

  return db.estoque;
}

function consumeInventory(db, nome, quantidade) {
  const medicamento = getInventory(db).find(item =>
    item.nome.toLocaleLowerCase("pt-BR") === nome.trim().toLocaleLowerCase("pt-BR")
  );

  if (!medicamento) {
    return { status: 404, erro: "Medicamento não encontrado no estoque." };
  }

  if (medicamento.quantidade < quantidade) {
    return {
      status: 409,
      erro: `Estoque insuficiente de ${medicamento.nome}. Disponível: ${medicamento.quantidade}.`
    };
  }

  medicamento.quantidade -= quantidade;
  return { medicamento };
}

function registerInventoryRoutes(app, readDB, writeDB) {
  app.get("/estoque", (req, res) => {
    res.json(getInventory(readDB()));
  });

  app.post("/estoque", (req, res) => {
    const nome = typeof req.body.nome === "string" ? req.body.nome.trim() : "";
    const quantidade = Number(req.body.quantidade);
    const unidade = typeof req.body.unidade === "string" ? req.body.unidade.trim() : "";
    const categoria = typeof req.body.categoria === "string" ? req.body.categoria.trim() : "";

    if (!nome || !Number.isSafeInteger(quantidade) || quantidade <= 0) {
      return res.status(400).json({ erro: "Informe o medicamento e uma quantidade inteira maior que zero." });
    }

    const db = readDB();
    const estoque = getInventory(db);
    const existente = estoque.find(item =>
      item.nome.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR")
    );

    if (existente) {
      return res.status(409).json({ erro: "Esse medicamento já está cadastrado. Use a opção de reposição." });
    }

    const medicamento = {
      id: Date.now(),
      nome,
      quantidade,
      unidade,
      categoria
    };

    estoque.push(medicamento);
    writeDB(db);
    res.status(201).json({ mensagem: "Medicamento cadastrado.", medicamento });
  });

  app.patch("/estoque/:id", (req, res) => {
    const variacao = Number(req.body.quantidade);

    if (!Number.isSafeInteger(variacao) || variacao === 0) {
      return res.status(400).json({ erro: "Informe uma variação inteira diferente de zero." });
    }

    const db = readDB();
    const medicamento = getInventory(db).find(item => String(item.id) === req.params.id);

    if (!medicamento) {
      return res.status(404).json({ erro: "Medicamento não encontrado." });
    }

    if (medicamento.quantidade + variacao < 0) {
      return res.status(409).json({ erro: "A quantidade não pode deixar o estoque negativo." });
    }

    medicamento.quantidade += variacao;
    writeDB(db);
    res.json({ medicamento });
  });

  app.delete("/estoque/:id", (req, res) => {
    const db = readDB();
    const estoque = getInventory(db);
    const indice = estoque.findIndex(item => String(item.id) === req.params.id);

    if (indice < 0) {
      return res.status(404).json({ erro: "Medicamento não encontrado." });
    }

    estoque.splice(indice, 1);
    writeDB(db);
    res.json({ mensagem: "Medicamento removido do estoque." });
  });
}

module.exports = { consumeInventory, getInventory, registerInventoryRoutes };
