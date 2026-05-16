const express = require("express");
const path = require("path");
const { MongoClient, ObjectId } = require("mongodb"); 

const app = express();
const PORT = process.env.PORT || 5000;

const uri = "mongodb+srv://dimamusike_db_user:mNYZIqxw55j6ujIl@cluster0.otuwye4.mongodb.net/AutoServiceDB?retryWrites=true&w=majority";
const client = new MongoClient(uri);
let db;

app.use(express.json()); 

app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));

// --- СКЛАД ---
app.get("/api/parts", async (req, res) => {
    try {
        const searchQuery = req.query.search;
        let query = {};
        if (searchQuery) query = { name: { $regex: searchQuery, $options: "i" } };
        const parts = await db.collection("parts").find(query).toArray();
        res.status(200).json(parts);
    } catch (error) { res.status(500).json({ error: "Помилка читання БД" }); }
});

app.post("/api/parts", async (req, res) => {
    const { sku, name, price, stock } = req.body;
    if (!sku || !name || price === undefined || stock === undefined) return res.status(400).json({ error: "Заповніть всі поля!" });
    try {
        await db.collection("parts").insertOne({ sku, name, price: Number(price), stock: Number(stock) });
        res.status(201).json({ message: "Запчастину додано!" });
    } catch (error) { res.status(500).json({ error: "Помилка БД" }); }
});

// --- НАРЯДИ ТА КАСА ---
app.get("/api/service-orders", async (req, res) => {
    try {
        const orders = await db.collection("service_orders").find({}).toArray();
        res.status(200).json(orders);
    } catch (error) { res.status(500).json({ error: "Помилка БД" }); }
});

app.post("/api/service-orders", async (req, res) => {
    const { car_vin, services } = req.body;
    if (!car_vin || !services || services.length === 0) return res.status(400).json({ error: "Недостатньо даних." });
    
    const newOrder = {
        order_number: Math.floor(Math.random() * 9000 + 1000),
        car_vin: car_vin,
        service: services[0].title,
        parts_used: [], // ПУСТИЙ КОШИК ДЛЯ ДЕТАЛЕЙ
        total_sum: services[0].cost, // ПОЧАТКОВА СУМА ТІЛЬКИ ЗА РОБОТУ
        box: "Не призначено",
        status: "Очікує",
        created_at: new Date()
    };
    try {
        const result = await db.collection("service_orders").insertOne(newOrder);
        newOrder.order_id = result.insertedId; 
        res.status(201).json({ message: "Наряд створено", order: newOrder });
    } catch (error) { res.status(500).json({ error: "Помилка БД" }); }
});

app.patch("/api/service-orders/:id", async (req, res) => {
    try {
        const { status, box } = req.body;
        const updateFields = {};
        if (status) updateFields.status = status;
        if (box !== undefined) updateFields.box = box;

        await db.collection("service_orders").updateOne({ _id: new ObjectId(req.params.id) }, { $set: updateFields });
        res.status(200).json({ message: "Оновлено" });
    } catch (error) { res.status(500).json({ error: "Помилка БД" }); }
});

// НОВИЙ ЕНДПОІНТ: Транзакція - Списати деталь і додати в чек машини
app.post("/api/service-orders/:orderId/add-part", async (req, res) => {
    try {
        const { orderId } = req.params;
        const { partId } = req.body;

        // 1. Знаходимо деталь
        const part = await db.collection("parts").findOne({ _id: new ObjectId(partId) });
        if (!part || part.stock <= 0) return res.status(400).json({ error: "Деталь відсутня на складі!" });

        // 2. Віднімаємо зі складу
        await db.collection("parts").updateOne({ _id: new ObjectId(partId) }, { $inc: { stock: -1 } });

        // 3. Додаємо в наряд (в масив parts_used) і збільшуємо загальну суму (total_sum)
        const partItem = { name: part.name, price: part.price, sku: part.sku };
        await db.collection("service_orders").updateOne(
            { _id: new ObjectId(orderId) },
            { 
                $push: { parts_used: partItem },
                $inc: { total_sum: part.price }
            }
        );

        res.status(200).json({ message: "Деталь успішно списано на автомобіль!" });
    } catch (error) { 
        res.status(500).json({ error: "Помилка додавання деталі" }); 
    }
});

async function startServer() {
    try {
        await client.connect();
        db = client.db("AutoServiceDB");
        console.log("✅ Підключено до MongoDB!");
        app.listen(PORT, () => console.log(`🚀 Сервер на http://localhost:${PORT}`));
    } catch (error) { console.error("❌ Помилка:", error); }
}
startServer();
