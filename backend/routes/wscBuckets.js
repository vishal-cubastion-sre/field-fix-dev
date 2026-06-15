import express from 'express';
import { WscBucketController } from '../controllers/WscBucketController.js';

const router = express.Router();

router.get('/', WscBucketController.list);
router.get('/:id/countries', WscBucketController.listCountries);
router.put('/:id', express.json(), WscBucketController.update);
router.patch('/countries/:countryId', express.json(), WscBucketController.reassignCountry);

export default router;
