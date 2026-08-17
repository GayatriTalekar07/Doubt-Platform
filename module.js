// module.js
const mongoose = require("mongoose");

const doubtSchema = new mongoose.Schema({
  subject: { type: String, required: true },
  text: { type: String, required: true },
  user: { type: String, required: true }, // actual username (visible to admin only)
  createdAt: { type: Date, default: Date.now },
});

// Virtual to populate solutions (not used in all queries but useful)
doubtSchema.virtual("solutions", {
  ref: "Solution",
  localField: "_id",
  foreignField: "doubtId",
});

doubtSchema.set("toObject", { virtuals: true });
doubtSchema.set("toJSON", { virtuals: true });

const solutionSchema = new mongoose.Schema({
  doubtId: { type: mongoose.Schema.Types.ObjectId, ref: "Doubt", required: true },
  doubtText: { type: String }, // snapshot of question
  subject: { type: String, required: true },
  text: { type: String, required: true },
  user: { type: String, required: true }, // solver username
  role: { type: String, enum: ["student", "teacher", "admin"], required: true },
  createdAt: { type: Date, default: Date.now },
});

const Doubt = mongoose.model("Doubt", doubtSchema);
const Solution = mongoose.model("Solution", solutionSchema);

module.exports = { Doubt, Solution };
