// server.js
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const mongoose = require("mongoose");
const { Doubt, Solution } = require("./module");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/doubtSolver";

// Connect to MongoDB (local)
mongoose
  .connect(MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(() => console.log("✅ MongoDB connected"))
  .catch((err) => console.error("❌ MongoDB connection error:", err));

// Serve static files from public
app.use(express.static(path.join(__dirname, "public")));

// helper: remove sensitive fields for student/teacher view
function anonDoubt(d) {
  return {
    _id: d._id.toString(),
    subject: d.subject,
    text: d.text,
    createdAt: d.createdAt,
  };
}

// helper: format solution for public
function publicSolution(s) {
  return {
    _id: s._id.toString(),
    doubtId: s.doubtId.toString(),
    subject: s.subject,
    text: s.text,
    user: s.user,
    role: s.role,
    doubtText: s.doubtText,
    createdAt: s.createdAt,
  };
}

// socket logic
io.on("connection", (socket) => {
  console.log("🔌 Client connected:", socket.id);

  // Client requests initial data
  socket.on("requestInit", async () => {
    try {
      // Fetch all doubts and solutions
      const doubts = await Doubt.find().sort({ createdAt: 1 }).lean();
      const doubtIds = doubts.map((d) => d._id);
      const solutions = await Solution.find({ doubtId: { $in: doubtIds } }).sort({ createdAt: 1 }).lean();

      // Prepare student/teacher init payload (anonymized doubts + all solutions)
      const initDoubts = doubts.map((d) => anonDoubt(d));
      const initSolutions = solutions.map((s) => publicSolution(s));

      // Prepare admin payload: full doubts with attached solutions
      const solutionsByDoubt = {};
      initSolutions.forEach((s) => {
        const id = s.doubtId.toString();
        solutionsByDoubt[id] = solutionsByDoubt[id] || [];
        solutionsByDoubt[id].push({
          id: s._id,
          subject: s.subject,
          text: s.text,
          user: s.user,
          role: s.role,
          doubtText: s.doubtText,
          createdAt: s.createdAt,
        });
      });

      const adminData = doubts.map((d) => ({
        id: d._id.toString(),
        subject: d.subject,
        text: d.text,
        user: d.user, // actual poster visible to admin
        createdAt: d.createdAt,
        solutions: solutionsByDoubt[d._id.toString()] || [],
      }));

      // emit
      socket.emit("initData", { doubts: initDoubts, solutions: initSolutions }); // for student/teacher
      socket.emit("adminData", adminData); // for admin
    } catch (err) {
      console.error("❌ requestInit error:", err);
    }
  });

  // New doubt posted
  socket.on("newDoubt", async (payload) => {
    try {
      // payload: { subject, text, user }
      const saved = await Doubt.create({
        subject: payload.subject,
        text: payload.text,
        user: payload.user || "Anonymous",
      });

      // Inform students/teachers (anonymized)
      io.emit("newDoubt", anonDoubt(saved));

      // Inform admin with full info
      io.emit("newDoubtAdmin", {
        id: saved._id.toString(),
        subject: saved.subject,
        text: saved.text,
        user: saved.user,
        createdAt: saved.createdAt,
        solutions: [],
      });

      console.log("📝 Saved doubt:", saved._id.toString());
    } catch (err) {
      console.error("❌ newDoubt error:", err);
    }
  });

  // New solution posted (by teacher or student)
  socket.on("postSolution", async (payload) => {
    try {
      // payload: { doubtId, subject, text, user, role, doubtText? }
      // ensure doubt exists (optional)
      const doubt = await Doubt.findById(payload.doubtId).lean();
      const doubtTextSnapshot = doubt ? doubt.text : payload.doubtText || "";

      const saved = await Solution.create({
        doubtId: payload.doubtId,
        subject: payload.subject,
        text: payload.text,
        user: payload.user,
        role: payload.role,
        doubtText: doubtTextSnapshot,
      });

      // Broadcast to student/teacher: newSolution
      io.emit("newSolution", publicSolution(saved));

      // For admin: fetch updated solutions for that doubt and emit update
      const relatedSolutions = await Solution.find({ doubtId: payload.doubtId }).sort({ createdAt: 1 }).lean();
      const formattedSolutions = relatedSolutions.map((s) => ({
        id: s._id.toString(),
        subject: s.subject,
        text: s.text,
        user: s.user,
        role: s.role,
        doubtText: s.doubtText,
        createdAt: s.createdAt,
      }));

      const updatedDoubt = await Doubt.findById(payload.doubtId).lean();

      io.emit("updateDoubtSolutions", {
        id: updatedDoubt._id.toString(),
        subject: updatedDoubt.subject,
        text: updatedDoubt.text,
        user: updatedDoubt.user,
        createdAt: updatedDoubt.createdAt,
        solutions: formattedSolutions,
      });

      console.log("💡 Saved solution:", saved._id.toString());
    } catch (err) {
      console.error("❌ postSolution error:", err);
    }
  });

  socket.on("disconnect", () => {
    console.log("❌ Client disconnected:", socket.id);
  });
});

// start
server.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
