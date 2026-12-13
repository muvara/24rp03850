const db = require('../config/db');

exports.getMyNotifications = async (req, res, next) => {
  try {
    const [notifications] = await db.query(
      `SELECT NotificationID, Title, Message, LinkUrl, IsRead, CreatedAt
       FROM Notification
       WHERE RecipientIdentifier = ?
       ORDER BY CreatedAt DESC
       LIMIT 30`,
      [req.user.id]
    );
    const unreadCount = notifications.filter((n) => !n.IsRead).length;
    return res.json({ notifications, unreadCount });
  } catch (err) {
    return next(err);
  }
};

exports.markAsRead = async (req, res, next) => {
  try {
    await db.query(
      'UPDATE Notification SET IsRead = TRUE WHERE NotificationID = ? AND RecipientIdentifier = ?',
      [req.params.id, req.user.id]
    );
    return res.json({ message: 'Notification marked as read.' });
  } catch (err) {
    return next(err);
  }
};

exports.markAllRead = async (req, res, next) => {
  try {
    await db.query(
      'UPDATE Notification SET IsRead = TRUE WHERE RecipientIdentifier = ? AND IsRead = FALSE',
      [req.user.id]
    );
    return res.json({ message: 'All notifications marked as read.' });
  } catch (err) {
    return next(err);
  }
};
