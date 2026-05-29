import pool from '../config/database.js';

class UserRegion {
  static async add(userId, region) {
    try {
      await pool.query(
        'INSERT INTO user_regions (user_id, region) VALUES ($1, $2)',
        [userId, region]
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

  static async remove(userId, region) {
    const result = await pool.query(
      'DELETE FROM user_regions WHERE user_id = $1 AND region = $2',
      [userId, region]
    );
    return result.rowCount > 0;
  }

  static async findByUser(userId) {
    const result = await pool.query(
      'SELECT region FROM user_regions WHERE user_id = $1 ORDER BY region',
      [userId]
    );
    return result.rows.map(row => row.region);
  }

  static async removeAll(userId) {
    await pool.query(
      'DELETE FROM user_regions WHERE user_id = $1',
      [userId]
    );
    return true;
  }

  static async setRegions(userId, regions) {
    // Remove all existing regions
    await this.removeAll(userId);
    
    // Add new regions
    if (Array.isArray(regions) && regions.length > 0) {
      for (const region of regions) {
        await this.add(userId, region);
      }
    }
    return true;
  }
}

export default UserRegion;

