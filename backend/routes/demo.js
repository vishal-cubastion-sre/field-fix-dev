import express from 'express';
import { seedVinsFromExcel } from '../scripts/seedVinExcel.js';

const router = express.Router();

router.post('/seed-vins', async (req, res) => {
    try {
        const result = await seedVinsFromExcel();
        res.json({ message: 'Seeding successful', ...result });
    } catch (error) {
        res.status(500).json({ error: 'Seeding failed', details: error.message });
    }
});

export default router;
