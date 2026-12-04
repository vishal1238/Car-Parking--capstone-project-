import mongoose from "mongoose";

const parkingAreaSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    label: { type: String, required: true, trim: true },
    prefix: { type: String, required: true, uppercase: true, trim: true, maxlength: 4 },
    description: { type: String, trim: true, default: "" }
  },
  { timestamps: true }
);

export default mongoose.model("ParkingArea", parkingAreaSchema);
