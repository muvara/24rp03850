require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');

async function seed() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    multipleStatements: true,
  });

  await conn.query(schemaSql);
  await conn.end();

  const db = require('../config/db');

  // Ensure Levels & ProfilePicture columns exist if schema was created earlier
  const [cols] = await db.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Option' AND COLUMN_NAME = 'Levels'`
  );
  if (cols.length === 0) {
    await db.query('ALTER TABLE `Option` ADD COLUMN Levels VARCHAR(120) NULL AFTER OptionName');
  }

  for (const tbl of ['Student', 'Supervisor']) {
    const [picCol] = await db.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'ProfilePicture'`,
      [tbl]
    );
    if (picCol.length === 0) {
      await db.query(`ALTER TABLE ${tbl} ADD COLUMN ProfilePicture VARCHAR(255) NULL AFTER PasswordHash`);
    }
  }

  // Ensure ProjectStatus includes Ready_For_Defense and remove IncubationStatus if present
  await db.query(
    `ALTER TABLE Project MODIFY COLUMN ProjectStatus
     ENUM('Pending', 'Approved', 'Ready_For_Defense', 'Rejected', 'Completed') NOT NULL DEFAULT 'Pending'`
  );
  const [incCol] = await db.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Project' AND COLUMN_NAME = 'IncubationStatus'`
  );
  if (incCol.length > 0) {
    await db.query('ALTER TABLE Project DROP COLUMN IncubationStatus');
  }

  // 1. Real RP-Musanze College Departments
  const departments = [
    ['AGR', 'Agricultural Engineering'],
    ['CEE', 'Civil Engineering'],
    ['EEE', 'Electrical and Electronics Engineering'],
    ['HM', 'Hospitality Management'],
    ['ICT', 'Information and Communication Technology'],
  ];
  for (const [code, name] of departments) {
    await db.query(
      `INSERT INTO Department (DepartmentCode, DepartmentName)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE DepartmentName = VALUES(DepartmentName)`,
      [code, name]
    );
  }

  // 2. Real RP-Musanze College Options & Qualification Levels
  const options = [
    ['CRP', 'Crop Production', 'Diploma, Advanced Diploma, Bachelor of Technology', 'AGR'],
    ['IDT', 'Irrigation and Drainage Technology', 'Diploma, Advanced Diploma, Bachelor of Technology', 'AGR'],
    ['FPT', 'Food Processing / Food Technology', 'Diploma, Advanced Diploma, Bachelor of Technology', 'AGR'],
    ['CST', 'Construction Technology', 'Diploma, Advanced Diploma, Bachelor of Technology', 'CEE'],
    ['HWT', 'Highway Technology', 'Diploma, Advanced Diploma, Bachelor of Technology', 'CEE'],
    ['WST', 'Water and Sanitation Technology', 'Diploma, Advanced Diploma, Bachelor of Technology', 'CEE'],
    ['ELA', 'Electrical Automation', 'Diploma, Advanced Diploma', 'EEE'],
    ['ELT', 'Electrical Technology', 'Bachelor of Technology', 'EEE'],
    ['CUL', 'Culinary Arts', 'Diploma, Advanced Diploma', 'HM'],
    ['FBO', 'Food and Beverage Operations', 'Diploma, Advanced Diploma', 'HM'],
    ['RDM', 'Room Division Management', 'Diploma, Advanced Diploma', 'HM'],
    ['IT', 'Information Technology', 'Diploma, Advanced Diploma, Bachelor of Technology', 'ICT'],
    ['EC', 'E-Commerce', 'Diploma, Advanced Diploma', 'ICT'],
  ];
  for (const [code, name, levels, dept] of options) {
    await db.query(
      `INSERT INTO \`Option\` (OptionCode, OptionName, Levels, DepartmentCode)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE OptionName = VALUES(OptionName), Levels = VALUES(Levels), DepartmentCode = VALUES(DepartmentCode)`,
      [code, name, levels, dept]
    );
  }

  // Migrate any legacy placeholder codes from initial seed if present
  const legacyMap = [
    ['SWD', 'EC'],
    ['CS', 'CST'],
    ['RE', 'ELT'],
    ['AGP', 'IDT'],
  ];
  for (const [oldCode, newCode] of legacyMap) {
    await db.query('UPDATE Project SET OptionCode = ? WHERE OptionCode = ?', [newCode, oldCode]);
    await db.query('UPDATE Student SET OptionCode = ? WHERE OptionCode = ?', [newCode, oldCode]);
    await db.query('UPDATE Supervisor SET OptionCode = ? WHERE OptionCode = ?', [newCode, oldCode]);
    await db.query('DELETE FROM `Option` WHERE OptionCode = ?', [oldCode]);
  }

  // 3. Seed Only MIS Admin Account (Password: Admin@1234)
  // Staff (HOD/Coordinator, Supervisor), Students, and Projects are added through the application.
  const staffHash = await bcrypt.hash('Admin@1234', 10);
  await db.query(
    `INSERT IGNORE INTO Supervisor
     (SupervisorEmail, SupervisorFirstName, SupervisorLastName, SupervisorPhoneNumber, PasswordHash, Role, OptionCode)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ['mis@rp.ac.rw', 'Patrick', 'Nshimiyimana', '+250788100004', staffHash, 'MIS_Admin', null]
  );

  console.log('FYP database schema, RP Musanze departments/options, and MIS Admin account initialized.');
}

if (require.main === module) {
  const db = require('../config/db');
  seed()
    .then(() => db.end())
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}

module.exports = { seed };
