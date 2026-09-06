// middlewares/verifyFirebaseToken.js
const admin = require('../firebase/firebaseAdmin');

const verifyFirebaseToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).send({ message: 'Unauthorized' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decodedToken = await admin.auth().verifyIdToken(token);
    req.user = decodedToken; // contains email, uid, etc.
    next();
  } catch (error) {
    return res.status(403).send({ message: 'Forbidden' });
  }
};

module.exports = verifyFirebaseToken;
