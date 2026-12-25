const mongoose = require("mongoose");

const customerSchema = new mongoose.Schema(
  {
    wooId: { type: Number, unique: true, sparse: true },
    salutation: { type: String },
    email: { type: String, required: false },
    firstName: { type: String },
    lastName: { type: String },
    taxNumber: { type: String },
    // No longer filled by the WooCommerce sync; kept so old values can be cleared
    role: { type: String },
    username: { type: String },
    billing: {
      first_name: String,
      last_name: String,
      company: String,
      address_1: String,
      address_2: String,
      city: String,
      state: String,
      postcode: String,
      country: String,
      email: String,
      phone: String,
    },
    shipping: {
      first_name: String,
      last_name: String,
      company: String,
      address_1: String,
      address_2: String,
      city: String,
      state: String,
      postcode: String,
      country: String,
    },
    avatar_url: String,
    // Set when the customer's personal data was erased on request
    anonymisedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  }
);

// Don't compile model here
module.exports = customerSchema;
