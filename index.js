
import express from "express";
import cors from "cors";
import {
  MongoClient,
  ServerApiVersion,
  ObjectId,
} from "mongodb";
import dotenv from "dotenv";
import { toNodeHandler } from "better-auth/node";
import { createAuth } from "./auth.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// MongoDB connection
const client = new MongoClient(process.env.MONGODB_URI, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

const db = client.db(process.env.DB_NAME);

// Better Auth instance
const auth = createAuth(db, client);

// CORS configuration
app.use(
  cors({
    origin: "http://localhost:3000",
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
  })
);

// Better Auth route MUST be before express.json()
app.all("/api/auth/*splat", toNodeHandler(auth));

// JSON middleware
app.use(express.json());

// ===============================
// 1. GET ALL BOOKS
// GET /books
// ===============================
app.get("/books", async (req, res) => {
  try {
    const books = await db.collection("books")
      .find()
      .sort({ addedAt: -1 })
      .toArray();

    res.send(books);
  } catch (error) {
    console.error(error);
    res.status(500).send({
      success: false,
      message: "Failed to fetch books",
    });
  }
});

// ===============================
// 2. GET SINGLE BOOK
// GET /books/:id
// ===============================
app.get("/books/:id", async (req, res) => {
  try {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        success: false,
        message: "Invalid book ID",
      });
    }

    const book = await db.collection("books").findOne({
      _id: new ObjectId(id),
    });

    if (!book) {
      return res.status(404).send({
        success: false,
        message: "Book not found",
      });
    }

    res.send(book);
  } catch (error) {
    console.error(error);
    res.status(500).send({
      success: false,
      message: "Failed to fetch book",
    });
  }
});

// ===============================
// 3. ADD NEW BOOK
// POST /books
// ===============================
app.post("/books", async (req, res) => {
  try {
    const {
      title,
      author,
      category,
      image,
      description,
      totalCopies,
      addedBy,
    } = req.body;

    if (!title || !author || !category || !image || !description) {
      return res.status(400).send({
        success: false,
        message: "Please provide all required book information",
      });
    }

    const copies = Number(totalCopies);

    if (!Number.isInteger(copies) || copies < 1) {
      return res.status(400).send({
        success: false,
        message: "Total copies must be at least 1",
      });
    }

    const newBook = {
      title,
      author,
      category,
      image,
      description,
      totalCopies: copies,
      availableCopies: copies,
      addedBy: addedBy || {},
      addedAt: new Date(),
    };

    const result = await db.collection("books").insertOne(newBook);

    res.status(201).send({
      success: true,
      message: "Book added successfully",
      insertedId: result.insertedId,
    });
  } catch (error) {
    console.error(error);
    res.status(500).send({
      success: false,
      message: "Failed to add book",
    });
  }
});

// ===============================
// 4. UPDATE BOOK
// PATCH /books/:id
// ===============================
app.patch("/books/:id", async (req, res) => {
  try {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        success: false,
        message: "Invalid book ID",
      });
    }

    const allowedFields = [
      "title",
      "author",
      "category",
      "image",
      "description",
      "totalCopies",
    ];

    const updatedData = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updatedData[field] = req.body[field];
      }
    });

    if (Object.keys(updatedData).length === 0) {
      return res.status(400).send({
        success: false,
        message: "No valid fields provided for update",
      });
    }

    if (updatedData.totalCopies !== undefined) {
      const copies = Number(updatedData.totalCopies);

      if (!Number.isInteger(copies) || copies < 1) {
        return res.status(400).send({
          success: false,
          message: "Total copies must be at least 1",
        });
      }

      const currentBook = await db.collection("books").findOne({
        _id: new ObjectId(id),
      });

      if (!currentBook) {
        return res.status(404).send({
          success: false,
          message: "Book not found",
        });
      }

      const borrowedCopies =
        currentBook.totalCopies - currentBook.availableCopies;

      if (copies < borrowedCopies) {
        return res.status(400).send({
          success: false,
          message: "Total copies cannot be less than borrowed copies",
        });
      }

      updatedData.totalCopies = copies;
      updatedData.availableCopies = copies - borrowedCopies;
    }

    const result = await db.collection("books").updateOne(
      { _id: new ObjectId(id) },
      { $set: updatedData }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({
        success: false,
        message: "Book not found",
      });
    }

    res.send({
      success: true,
      message: "Book updated successfully",
    });
  } catch (error) {
    console.error(error);
    res.status(500).send({
      success: false,
      message: "Failed to update book",
    });
  }
});

// ===============================
// 5. DELETE BOOK
// DELETE /books/:id
// ===============================
app.delete("/books/:id", async (req, res) => {
  try {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        success: false,
        message: "Invalid book ID",
      });
    }

    const activeBorrow = await db.collection("borrows").findOne({
      bookId: new ObjectId(id),
    });

    if (activeBorrow) {
      return res.status(400).send({
        success: false,
        message: "This book has active borrows and cannot be deleted",
      });
    }

    const result = await db.collection("books").deleteOne({
      _id: new ObjectId(id),
    });

    if (result.deletedCount === 0) {
      return res.status(404).send({
        success: false,
        message: "Book not found",
      });
    }

    res.send({
      success: true,
      message: "Book deleted successfully",
    });
  } catch (error) {
    console.error(error);
    res.status(500).send({
      success: false,
      message: "Failed to delete book",
    });
  }
});

// ===============================
// 6. BORROW BOOK
// POST /borrows
// ===============================
app.post("/borrows", async (req, res) => {
  const {
    bookId,
    userEmail,
    userName,
    borrowDate,
    returnDate,
  } = req.body;

  if (
    !ObjectId.isValid(bookId) ||
    !userEmail ||
    !borrowDate ||
    !returnDate ||
    !Number.isFinite(Date.parse(borrowDate)) ||
    !Number.isFinite(Date.parse(returnDate)) ||
    new Date(returnDate) <= new Date(borrowDate)
  ) {
    return res.status(400).send({
      success: false,
      message: "Please provide valid borrow information",
    });
  }

  const session = client.startSession();

  try {
    let insertedId;

    await session.withTransaction(async () => {
      const book = await db.collection("books").findOne(
        { _id: new ObjectId(bookId) },
        { session }
      );

      if (!book) throw new Error("BOOK_NOT_FOUND");

      const existingBorrow = await db.collection("borrows").findOne(
        {
          bookId: new ObjectId(bookId),
          userEmail,
        },
        { session }
      );

      if (existingBorrow) throw new Error("ALREADY_BORROWED");

      const updateResult = await db.collection("books").updateOne(
        {
          _id: new ObjectId(bookId),
          availableCopies: { $gt: 0 },
        },
        {
          $inc: { availableCopies: -1 },
        },
        { session }
      );

      if (updateResult.modifiedCount !== 1) {
        throw new Error("BOOK_NOT_AVAILABLE");
      }

      const borrowResult = await db.collection("borrows").insertOne(
        {
          bookId: new ObjectId(bookId),
          bookTitle: book.title,
          bookImage: book.image,
          userName: userName || "",
          userEmail,
          borrowDate: new Date(borrowDate),
          returnDate: new Date(returnDate),
        },
        { session }
      );

      insertedId = borrowResult.insertedId;
    });

    res.status(201).send({
      success: true,
      message: "Book borrowed successfully",
      insertedId,
    });
  } catch (error) {
    console.error(error);

    const errors = {
      BOOK_NOT_FOUND: [404, "Book not found"],
      BOOK_NOT_AVAILABLE: [400, "Book is not available"],
      ALREADY_BORROWED: [409, "You have already borrowed this book"],
    };

    const [status, message] = errors[error.message] || [
      500,
      "Failed to borrow book",
    ];

    res.status(status).send({
      success: false,
      message,
    });
  } finally {
    await session.endSession();
  }
});

// ===============================
// 7. GET USER'S BORROWED BOOKS
// GET /borrows?email=user@email.com
// ===============================
app.get("/borrows", async (req, res) => {
  try {
    const userEmail = req.query.email;

    if (!userEmail) {
      return res.status(400).send({
        success: false,
        message: "User email is required",
      });
    }

    const borrows = await db.collection("borrows")
      .find({ userEmail })
      .sort({ borrowDate: -1 })
      .toArray();

    res.send(borrows);
  } catch (error) {
    console.error(error);
    res.status(500).send({
      success: false,
      message: "Failed to fetch borrowed books",
    });
  }
});

// ===============================
// 8. RETURN BOOK
// DELETE /borrows/:id
// ===============================
app.delete("/borrows/:id", async (req, res) => {
  const id = req.params.id;

  if (!ObjectId.isValid(id)) {
    return res.status(400).send({
      success: false,
      message: "Invalid borrow ID",
    });
  }

  const session = client.startSession();

  try {
    await session.withTransaction(async () => {
      const borrow = await db.collection("borrows").findOne(
        { _id: new ObjectId(id) },
        { session }
      );

      if (!borrow) throw new Error("BORROW_NOT_FOUND");

      const bookUpdate = await db.collection("books").updateOne(
        { _id: borrow.bookId },
        { $inc: { availableCopies: 1 } },
        { session }
      );

      if (bookUpdate.matchedCount !== 1) {
        throw new Error("BOOK_NOT_FOUND");
      }

      await db.collection("borrows").deleteOne(
        { _id: new ObjectId(id) },
        { session }
      );
    });

    res.send({
      success: true,
      message: "Book returned successfully",
    });
  } catch (error) {
    console.error(error);

    const errors = {
      BORROW_NOT_FOUND: [404, "Borrow record not found"],
      BOOK_NOT_FOUND: [404, "Related book not found"],
    };

    const [status, message] = errors[error.message] || [
      500,
      "Failed to return book",
    ];

    res.status(status).send({
      success: false,
      message,
    });
  } finally {
    await session.endSession();
  }
});

// ===============================
// HOME ROUTE
// ===============================
app.get("/", (req, res) => {
  res.send("BookNook Server is Running!");
});

// ===============================
// HEALTH CHECK
// ===============================
app.get("/health", (req, res) => {
  res.json({
    success: true,
    message: "BookNook API is healthy!",
  });
});

// ===============================
// START SERVER
// ===============================
async function startServer() {
  try {
    await client.connect();

    await db.command({ ping: 1 });

    await db.collection("borrows").createIndex(
      { bookId: 1, userEmail: 1 },
      { unique: true }
    );

    console.log("MongoDB Connected Successfully!");

    app.listen(PORT, () => {
      console.log(`BookNook Server running on port ${PORT}`);
      console.log("Better Auth route: /api/auth/*");
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
}

startServer();
