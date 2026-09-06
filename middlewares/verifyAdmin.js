// middlewares/verifyAdmin.js
const verifyAdmin = async (req, res, next) => {
  const email = req.user?.email; // Set by verifyFirebaseToken middleware
  if (!email) {
    return res.status(403).send({ message: 'Forbidden: No email found' });
  }

  const user = await usersCollection.findOne({ email });

  if (!user || user.role !== 'admin') {
    return res.status(403).send({ message: 'Forbidden: Not an admin' });
  }

  next(); // User is verified as admin
};

module.exports = verifyAdmin;
