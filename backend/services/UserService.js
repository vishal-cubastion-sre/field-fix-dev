import { UserModel } from '../models/UserModel.js';

const DEMO_EMAIL = 'cubastion.yadav@daimlertruck.com';

export class UserService {
  static async getActiveUser() {
    const user = await UserModel.findByEmail(DEMO_EMAIL);
    if (!user) {
      throw new Error('User not found');
    }
    return user;
  }

  static async updateActiveUser(data) {
    const user = await UserModel.updateByEmail(DEMO_EMAIL, data);
    if (!user) {
      throw new Error('User not found');
    }
    return user;
  }
}

