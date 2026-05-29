import pool from '../config/database.js';

class UserCountry {
  static async add(userId, country) {
    try {
      await pool.query(
        'INSERT INTO user_countries (user_id, country) VALUES ($1, $2)',
        [userId, country]
      );
      return true;
    } catch (error) {
      // Ignore duplicate entry errors (already exists)
      if (error.code === '23505') { // Unique violation
        return false;
      }
      throw error;
    }
  }

  static async remove(userId, country) {
    const result = await pool.query(
      'DELETE FROM user_countries WHERE user_id = $1 AND country = $2',
      [userId, country]
    );
    return result.rowCount > 0;
  }

  static async findByUser(userId) {
    const result = await pool.query(
      'SELECT country FROM user_countries WHERE user_id = $1 ORDER BY country',
      [userId]
    );
    return result.rows.map(row => row.country);
  }

  static async removeAll(userId) {
    await pool.query(
      'DELETE FROM user_countries WHERE user_id = $1',
      [userId]
    );
    return true;
  }

  static async setCountries(userId, countries) {
    // Remove all existing countries
    await this.removeAll(userId);
    
    // Add new countries
    if (Array.isArray(countries) && countries.length > 0) {
      for (const country of countries) {
        await this.add(userId, country);
      }
    }
    return true;
  }
}

export default UserCountry;

