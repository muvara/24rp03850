const db = require('../config/db');

async function createNotification({ recipientId, recipientRole, title, message, linkUrl = null }) {
  if (!recipientId || !recipientRole) return;
  try {
    await db.query(
      `INSERT INTO Notification (RecipientIdentifier, RecipientRole, Title, Message, LinkUrl)
       VALUES (?, ?, ?, ?, ?)`,
      [recipientId, recipientRole, title, message, linkUrl]
    );
  } catch (err) {
    console.error('Notification error:', err.message);
  }
}

async function notifyOptionCoordinators({ optionCode, title, message, linkUrl = '/coordinator' }) {
  try {
    const [coords] = await db.query(
      `SELECT SupervisorEmail FROM Supervisor
       WHERE Role = 'Coordinator' AND (OptionCode = ? OR OptionCode IS NULL)`,
      [optionCode]
    );
    let targets = coords;
    if (targets.length === 0) {
      const [allCoords] = await db.query(
        "SELECT SupervisorEmail FROM Supervisor WHERE Role = 'Coordinator'"
      );
      targets = allCoords;
    }
    for (const c of targets) {
      await createNotification({
        recipientId: c.SupervisorEmail,
        recipientRole: 'Coordinator',
        title,
        message,
        linkUrl,
      });
    }
  } catch (err) {
    console.error('Coordinator notification error:', err.message);
  }
}

module.exports = { createNotification, notifyOptionCoordinators };
