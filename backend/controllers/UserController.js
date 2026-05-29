import { UserService } from '../services/UserService.js';

export class UserController {
  static async getActive(req, res, next) {
    try {
      const user = await UserService.getActiveUser();
      res.json(user);
    } catch (error) {
      if (error.message === 'User not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async updateActive(req, res, next) {
    try {
      const user = await UserService.updateActiveUser(req.body);
      res.json(user);
    } catch (error) {
      if (error.message === 'User not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }
}

