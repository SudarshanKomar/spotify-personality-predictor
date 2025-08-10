require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');

const app = express();
const PORT = 3000;

app.use(cors());
app.use('/api/auth', authRoutes);

app.listen(PORT, () => {
  console.log(`Server running at http://127.0.0.1:${PORT}`);
});
