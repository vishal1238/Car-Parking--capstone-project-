export function errorHandler(error, _req, res, _next) {
  console.error(error);

  if (error.code === 11000) {
    return res.status(400).json({ message: "An account with this email already exists" });
  }

  if (error.name === "ValidationError" || error.name === "CastError") {
    return res.status(400).json({ message: error.message || "Invalid request data" });
  }

  return res.status(500).json({ message: "Request could not be completed" });
}
