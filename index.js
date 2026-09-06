const express = require('express')
const app = express()
const port =process.env.PORT || 3000;

const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('cloudinary').v2;

var cors = require('cors')
// import 'dotenv/config'
require('dotenv').config();





app.use(cors());
app.use(express.json());

const admin = require('firebase-admin');
const verifyFirebaseToken = require('./middlewares/firebaseMiddleware.js');
const verifyAdmin = require('./middlewares/verifyAdmin');



const PDFDocument = require('pdfkit');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.xjnpbnh.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

const db = client.db('eduManage');
const usersCollection = db.collection('users');
const teacherRequestsCollection=db.collection('teacherReq');
const classCollection=db.collection('classes');
const assignmentCollection=db.collection('assignments');
const enrolledclasses=db.collection('enrolledClass');
const paymentsCollection=db.collection('paidClasses');
const submissionsCollection=db.collection('submittedAssignments');
 const ratingsCollection = db.collection('ratingsCollection');

async function run() {

  app.post('/create-payment-intent', async (req, res) => {
    const amount=req.body.amount;
  const paymentIntent = await stripe.paymentIntents.create({
    amount: amount, // amount in cents
    currency: 'usd',
    payment_method_types: ['card'],
  });
  res.send({clientSecret: paymentIntent.client_secret});
});


app.post('/payments', async (req, res) => {
  const {
    classId,
    title,
    image,
    teacher,
    name,
    email,
    transactionId,
    amount,
    method
  } = req.body;

  try {
    // Check if already paid
    const alreadyPaid = await paymentsCollection.findOne({ classId, email });
    if (alreadyPaid) {
      return res.status(400).send({ message: 'Already paid for this class' });
    }

    // Insert payment
    const paymentDoc = {
      classId,
      title,
      image,
      teacher,
      name,
      email,
      transactionId,
      amount,
      method: method || 'card', // optional field
      createdAt: new Date(),
      status: 'paid',
    };

    const result = await paymentsCollection.insertOne(paymentDoc);

    // (Optional) Mark class enrollment, increase student count, etc.
    await classCollection.updateOne(
      { _id: new ObjectId(classId) },
      { $inc: { enrolled: 1 } } // make sure 'enrolled' field exists
    );

    res.send({ success: true, insertedId: result.insertedId });
  } catch (err) {
    console.error('Payment insert error:', err.message);
    res.status(500).send({ success: false, message: 'Payment failed' });
  }
});

app.post('/payments/validate', async (req, res) => {
  const { email, classId } = req.body;

  if (!email || !classId) {
    return res.status(400).send({ message: 'Email and classId are required' });
  }

  try {
    const existingPayment = await paymentsCollection.findOne({ email, classId });

    if (existingPayment) {
      return res.send({ exists: true });
    } else {
      return res.send({ exists: false });
    }
  } catch (error) {
    console.error('Validation error:', error.message);
    res.status(500).send({ message: 'Server error during validation' });
  }
});




app.post('/users', async (req, res) => {
  try {
    const newuser = req.body;
    console.log(newuser)
    if (!newuser?.email) {
      return res.status(400).json({ message: 'Email is required' });
    }

    // Optional: Check if user already exists
    const existing = await usersCollection.findOne({ email: newuser.email });
    if (existing) {
      return res.status(409).json({ message: 'User already exists' });
    }

    const result = await usersCollection.insertOne(newuser);
    res.status(201).json(result);
  } catch (error) {
    console.error('Error creating user:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});


app.post('/teacher-requests', async (req, res) => {
  const newRequest = req.body;
  newRequest.status = 'pending';

  try {
    const result = await teacherRequestsCollection.insertOne(newRequest);
    res.status(201).json(result);
  } catch (error) {
    console.error('Error submitting teacher request:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/addclass', async (req, res) => {
  const classData = req.body;
  classData.status = 'pending';
  classData.createdAt = new Date();

  try {
    const result = await classCollection.insertOne(classData);
    res.status(201).json({ insertedId: result.insertedId });
  } catch (err) {
    console.error('Error adding class:', err);
    res.status(500).json({ message: 'Failed to add class' });
  }
});

app.post('/assignments', async (req, res) => {
  const assignment = req.body;
  const classId=req.body.classId;
  try {
    const result = await assignmentCollection.insertOne(assignment);
     await classCollection.updateOne(
      { _id: new ObjectId(classId) },
      { $inc: { totalAssignments: 1 } } // make sure 'enrolled' field exists
    );

    res.send(result);
  } catch (err) {
    res.status(500).json({ message: 'Failed to create assignment', error: err.message });
  }
});
app.post('/enrolledclasses', async (req, res) => {
  const student = req.body;

  try {
    const result = await enrolledclasses.insertOne(student);
    res.send(result);
  } catch (err) {
    res.status(500).json({ message: 'Failed to create assignment', error: err.message });
  }
});

app.post('/assignments/submit', async (req, res) => {
  const { assignmentId, classId, submission,student,email } = req.body;
  // Add auth if needed: req.user.email, etc.

  await submissionsCollection.insertOne({
    assignmentId,
    classId,
    student,
    email,
    submission,
    createdAt: new Date(),
  });

     await classCollection.updateOne(
      { _id: new ObjectId(classId) },
      { $inc: { submittedAssignments: 1 } } // make sure 'enrolled' field exists
    );

  res.send({ message: 'Submission successful' });
});


app.get('/users/role',verifyFirebaseToken, async (req, res) => {
  const email = req.query.email;
  if (!email) {
    return res.status(400).send({ message: 'Missing email' });
  }

  const user = await usersCollection.findOne({ email });
  if (!user) {
    return res.status(404).send({ message: 'User not found' });
  }

  res.send({ role: user.role || 'student' }); // default to 'student'
});


// GET submitted assignments by email and classId
app.get('/assignments/submitted',verifyFirebaseToken, async (req, res) => {
  const { email, classId } = req.query;

  if (!email || !classId) {
    return res.status(400).send({ message: 'Missing email or classId' });
  }

  const submissions = await submissionsCollection
    .find({ email, classId })
    .toArray();

  res.send(submissions); // will include assignmentId
});

// GET all feedback (ratings)




// app.get('/paid/classes', async (req, res) => {
//   const { email, classId } = req.query;

//   if (!email || !classId) {
//     return res.status(400).send({ message: 'Missing email or classId' });
//   }

//   const payment = await paymentsCollection.findOne({ email, classId });

//   if (!payment) {
//     return res.send({ exists: false });
//   }

//   res.send({ exists: true, payment });
// });

app.get('/stats/summary', async (req, res) => {
  try {
    const totalUsers = await usersCollection.estimatedDocumentCount();
    const totalClasses = await classCollection.estimatedDocumentCount();
    const totalEnrollment = await paymentsCollection.estimatedDocumentCount();

    res.send({
      totalUsers,
      totalClasses,
      totalEnrollment,
    });
  } catch (error) {
    console.error('Stats Error:', error);
    res.status(500).send({ message: 'Failed to fetch statistics' });
  }
});


app.post('/ratings', async (req, res) => {
    try {
      const { description, rating, date, user_email,
        user_name,classId,className,image } = req.body;

      if (!description || !rating || !date) {
        return res.status(400).json({ message: 'All fields are required' });
      }

      const result = await ratingsCollection.insertOne({
        description,
        rating,
        user_email,
        user_name,
        classId,
        className,
        image,
        date: new Date(date),
      });

      res.status(201).json({ message: 'Rating added', insertedId: result.insertedId });
    } catch (error) {
      console.error('Error adding rating:', error);
      res.status(500).json({ message: 'Internal Server Error' });
    }
  });

  app.get('/api/free-classes', async (req, res) => {
  try {
    // Fetch classes with enrolled:0 OR no enrolled field
    const freeClasses = await classCollection
      .find({
        $or: [
          { enrolled: 0 },
          { enrolled: { $exists: false } }
        ]
      })
      .toArray();

    res.json(freeClasses);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching free classes', error: err });
  }
});

  // GET all feedback (ratings)
app.get('/ratings', async (req, res) => {
  try {
    const ratings = await ratingsCollection.find().toArray();
    res.send(ratings);
  } catch (error) {
    res.status(500).send({ message: 'Failed to fetch ratings', error });
  }
});

// GET total enrollments
app.get('/progress/enrollments/:classId',verifyFirebaseToken, async (req, res) => {
  const count = await paymentsCollection.countDocuments({ classId: req.params.classId });
  res.send({ count });
});

// GET total assignments
app.get('/progress/assignments/:classId',verifyFirebaseToken, async (req, res) => {
  const count = await assignmentCollection.countDocuments({ classId: req.params.classId });
  res.send({ count });
});

// GET total submissions
app.get('/progress/submissions/:classId',verifyFirebaseToken, async (req, res) => {
  const count = await submissionsCollection.countDocuments({ classId: req.params.classId });
  res.send({ count });
});




app.get('/class/assignment/:id',verifyFirebaseToken, async (req, res) => {
  const id = req.params.id;

  if (!ObjectId.isValid(id)) {
    return res.status(400).send({ message: 'Invalid  class ID' });
  }

  const ass = await assignmentCollection.find({ classId:id }).toArray();

  if (!ass) {
    return res.send('No Assignment found' );
  }

  res.send(ass);
});


// GET /payments/status?classId=abc123&userEmail=user@example.com
app.get('/payments/status',verifyFirebaseToken, async (req, res) => {
  const { classId, userEmail } = req.query;

  if (!classId || !userEmail) {
    return res.status(400).send({ message: 'Missing classId or userEmail' });
  }

  const exists = await paymentsCollection.findOne({ classId, userEmail });

  res.send({ paid: !!exists });
});



app.get('/updateclasses/:classid', async (req, res) => {
  const {classid} = req.params;

  try {
    const result = await classCollection.findOne({ _id: new ObjectId(classid) });
    if (!result) {
      return res.status(404).json({ message: 'Class not found' });
    }
    res.send(result);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch class' });
  }
});


app.get('/payments/download/:transactionId',verifyFirebaseToken, async (req, res) => {
  const { transactionId } = req.params;

  try {
    const payment = await paymentsCollection.findOne({ transactionId });

    if (!payment) {
      return res.status(404).send({ message: 'Payment not found' });
    }

    const doc = new PDFDocument();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=payment-${transactionId}.pdf`);

    doc.pipe(res);

    doc.fontSize(18).text('EduManage - Payment Receipt', { align: 'center' });
    doc.moveDown();

    doc.fontSize(14).text(`Transaction ID: ${payment.transactionId}`);
    doc.text(`Name: ${payment.name}`);
    doc.text(`Email: ${payment.email}`);
    doc.text(`Class Name: ${payment.title}`);
    doc.text(`Amount Paid: $${payment.amount}`);
    doc.text(`Payment Status: ${payment.status}`);
    doc.text(`Payment Method: ${payment.method}`);
    doc.text(`Date: ${new Date(payment.createdAt).toLocaleString()}`);

    doc.end();
  } catch (err) {
    console.error('Error generating receipt:', err.message);
    res.status(500).send({ message: 'Failed to generate receipt' });
  }
});

app.get('/payments/by-email',verifyFirebaseToken, async (req, res) => {
  const email = req.query.email;

  if (!email) {
    return res.status(400).send({ message: 'Email is required' });
  }

  const payments = await paymentsCollection.find({ email }).toArray();
  res.send(payments);
});


// GET /api/users?email=user@example.com
app.get('/api/users',verifyFirebaseToken, async (req, res) => {
  const email = req.query.email;
  if (!email) return res.status(400).send({ message: 'Email is required' });

  const user = await usersCollection.findOne({ email });
  if (!user) return res.status(404).send({ message: 'User not found' });

  res.send(user);
});


app.get('/users', async (req, res) => {
  try {
    const users = await usersCollection.find().toArray();
    res.json(users);
  } catch (error) {
    console.error('Failed to fetch users:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
});


app.get('/rooms', async (req, res) => {
  const sort = req.query.sort;
  let sortOption = {};

  if (sort === 'low') {
    sortOption = { rent: 1 }; 
  } else if (sort === 'high') {
    sortOption = { rent: -1 }; 
  } else {
    sortOption = { room_number: 1 };
  }

  try {
    const rooms = await roomsCollection.find().sort(sortOption).toArray();
    res.json(rooms);
  } catch (error) {
    console.error('Error fetching rooms:', error);
    res.status(500).json({ error: 'Failed to fetch rooms' });
  }
});

app.get('/classes',verifyFirebaseToken, async (req, res) => {
  const page=parseInt(req.query.page);
  const size= parseInt(req.query.limit);

  const result = await classCollection.find().skip((page-1)*size).limit(size).toArray();
  res.send(result);
});

app.get('/classes/popular', async (req, res) => {
  try {
    const popularClasses = await classCollection
      .find({ status: 'accepted' })
      .sort({ enrolled: -1 })
      .limit(6)
      .toArray();

    res.send(popularClasses);
  } catch (error) {
    console.error('Error fetching popular classes:', error);
    res.status(500).send({ message: 'Internal Server Error' });
  }
});


app.get('/classCount', async(req,res)=>{
  const totalItems= await classCollection.estimatedDocumentCount();
  res.send({totalItems})
})

app.get('/teachers', async (req, res) => {
  try {
    const teachers = await usersCollection.find({ role: 'teacher' }).toArray();
    res.json(teachers);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching teachers', error: err });
  }
});


app.get('/classes/:id',verifyFirebaseToken, async (req, res) => {
  const { id } = req.params;

  try {
    const classData = await classCollection.findOne({ _id: new ObjectId(id) });

    if (!classData) {
      return res.status(404).send({ message: 'Class not found' });
    }

    res.send(classData);
  } catch (error) {
    console.error('Error fetching class by ID:', error.message);
    res.status(500).send({ message: 'Invalid class ID or database error' });
  }
});


app.get('/myclasses',verifyFirebaseToken, async (req, res) => {
  const email = req.query.email;
  let query = {};
  if (email) {
    query.email = email;
  }

  try {
    const result = await classCollection.find(query).toArray();
    res.json(result);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching classes' });
  }
});

app.delete('/myclasses/:id', async (req, res) => {
  const id = req.params.id;
  try {
    const result = await classCollection.deleteOne({ _id: new ObjectId(id) });
    res.json({ deletedCount: result.deletedCount });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete class' });
  }
});

// GET /api/classes/approved
// app.get('/class/approved',verifyFirebaseToken, async (req, res) => {
//   const classes = await classCollection.find({ status: 'accepted' }).toArray();
//   res.send(classes);
// });
// server.js or routes file
app.get('/class/approved', async (req, res) => {
  try {
    const { sort, page: pageQ, limit: limitQ } = req.query;
    const page = parseInt(pageQ) || 1;
    const limit = parseInt(limitQ) || 6;
    const skip = (page - 1) * limit;

    const filter = { status: 'accepted' };

    // Build sort stage only if needed
    let sortStage = {};
    if (sort === 'low') sortStage = { price: 1 };
    else if (sort === 'high') sortStage = { price: -1 };

    const pipeline = [
      { $match: filter },
      ...(Object.keys(sortStage).length ? [{ $sort: sortStage }] : []),
      { $skip: skip },
      { $limit: limit },
    ];

    const classes = await classCollection.aggregate(pipeline).toArray();
    const total = await classCollection.countDocuments(filter);

    res.send({ classes, total });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: 'Internal server error' });
  }
});






app.patch('/class/enroll/:id', async (req, res) => {
  const classId = req.params.id;
  const { email } = req.body;

  const existingClass = await classCollection.findOne({ _id: new ObjectId(classId) });

  if (!existingClass) return res.status(404).send({ message: 'Class not found' });

  // Prevent duplicate email
  if (existingClass.students?.includes(email)) {
    return res.status(400).send({ message: 'Already enrolled' });
  }

  const updated = await classCollection.updateOne(
    { _id: new ObjectId(classId) },
    { $addToSet: { students: email } } // ensures no duplicates
  );

  res.send(updated);
});



app.patch('/users/admin/:email', async (req, res) => {
  const email = req.params.email;

  try {
    const user = await usersCollection.findOne({ email });

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const newRole = user.role === 'admin' ? 'student' : 'admin';

    const updateResult = await usersCollection.updateOne(
      { email },
      { $set: { role: newRole } }
    );

    res.json({ modifiedCount: updateResult.modifiedCount, newRole });
  } catch (error) {
    console.error('Error updating user role:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

const { ObjectId } = require('mongodb');

app.patch('/classes/:id', async (req, res) => {
  const classId = req.params.id;
  const updatedData = req.body;

  try {
    const result = await classCollection.updateOne(
      { _id: new ObjectId(classId) },
      { $set: updatedData }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({ message: 'Class not found' });
    }

    res.send({
      message: 'Class updated successfully',
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    console.error('Update error:', error);
    res.status(500).send({ message: 'Internal server error' });
  }
});


app.patch('/classes/status/:id', async (req, res) => {
  const id = req.params.id;
  const { status } = req.body;

  try {
    const result = await classCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: { status } }
    );

    res.send(result);
  } catch (error) {
    res.status(500).json({ message: 'Status update failed' });
  }
});


// app.get('/findusers',verifyFirebaseToken, async (req, res) => {
//   const search = req.query.email; // same query param, but match both name/email

//   const query = search
//     ? {
//         $or: [
//           { email: { $regex: search, $options: 'i' } },
//           { name: { $regex: search, $options: 'i' } },
//         ],
//       }
//     : {};

//   try {
//     const users = await usersCollection.find(query).toArray();
//     res.json(users);
//   } catch (err) {
//     console.error('Error fetching users:', err);
//     res.status(500).json({ message: 'Server error' });
//   }
// });

// app.get('/teacher-requests',verifyFirebaseToken, async (req, res) => {
//   const status = req.query.status;

//   let query = {};
//   if (status === 'pendingOrRejected') {
//     query = { status: { $in: ['pending', 'rejected'] } };
//   }

//   const requests = await teacherRequestsCollection.find(query).toArray();
//   res.json(requests);
// });


// GET /teacher-requests?page=1&limit=10


app.get('/findusers', async (req, res) => {
  const email = req.query.email || '';
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 5;
  const skip = (page - 1) * limit;

  const query = {
    $or: [
      { email: { $regex: email, $options: 'i' } },
      { name: { $regex: email, $options: 'i' } }
    ]
  };

  const users = await usersCollection.find(query).skip(skip).limit(limit).toArray();
  const total = await usersCollection.countDocuments(query);

  res.send({ users, total });
});

app.get('/teacher-requests', async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  const total = await teacherRequestsCollection.countDocuments();
  const requests = await teacherRequestsCollection
    .find()
    .skip(skip)
    .limit(limit)
    .toArray();

  res.send({
    requests,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  });
});


app.get('/teacher-pending',verifyFirebaseToken, async (req, res) => {
  const status = req.query.status;


    query = { status: 'pending' };


  const requests = await teacherRequestsCollection.find(query).toArray();
  res.json(requests);
});

app.patch('/teacher-requests/approve/:id', async (req, res) => {
  const requestId = req.params.id;
  const { email } = req.body;

  try {
    // Update request status to 'accepted'
    const requestResult = await teacherRequestsCollection.updateOne(
      { _id: new ObjectId(requestId) },
      { $set: { status: 'accepted' } }
    );

    // Update user role to 'teacher'
    const userResult = await usersCollection.updateOne(
      { email },
      { $set: { role: 'teacher' } }
    );

    res.json({
      message: 'Request approved and role updated',
      modifiedRequest: requestResult.modifiedCount,
      modifiedUser: userResult.modifiedCount,
    });
  } catch (err) {
    res.status(500).json({ message: 'Approval failed', error: err.message });
  }
});


app.patch('/teacher-requests/reject/:id', async (req, res) => {
  const requestId = req.params.id;

  try {
    const result = await teacherRequestsCollection.updateOne(
      { _id: new ObjectId(requestId) },
      { $set: { status: 'rejected' } }
    );
    console.log(result)
    res.json({ modifiedCount: result.modifiedCount });
  } catch (err) {
    res.status(500).json({ message: 'Error rejecting request' });
  }
});









  try {
    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();
    // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    // console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);








// 1. Cloudinary Config
cloudinary.config({
  cloud_name: process.env.CLOUDE_NAME,
  api_key: process.env.API_KEY,
  api_secret: process.env.API_SECRET,
});

// 2. Storage Configuration
const storage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'eduManage', // optional folder name in Cloudinary
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    transformation: [{ width: 800, height: 800, crop: 'limit' }],
  },
});

// 3. Multer Setup
const upload = multer({ storage });



// 5. Upload Route
app.post('/api/upload', upload.single('image'), (req, res) => {
  if (!req.file || !req.file.path) {
    return res.status(400).json({ error: 'Image upload failed' });
  }

  res.json({ imageUrl: req.file.path }); // Cloudinary secure URL
});


app.get('/', (req, res) => {
  res.send('Hello World!')
})

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`)
})
