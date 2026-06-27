const asyncHandler = require('express-async-handler');
const Product = require('../models/productModel');
const saleListModel = require('../models/saleListModel');
const saleModel = require('../models/saleModel');
const ProductTrash = require('../models/ProductTrashModel');
const getCurDate = require('../utils/getCurDate');
// Create Prouct
const createProduct = asyncHandler(async (req, res) => {
  const { name, sku, category, quantity, description, color, type, purchasePrice, salePrice } =
    req.body;
  console.log('backend', req.body);
  // Validation;
  if (
    !name ||
    !category ||
    !quantity ||
    !description ||
    !color ||
    !type ||
    !purchasePrice ||
    !salePrice
  ) {
    res.status(400);
    throw new Error('Please fill in all fields');
  }
  if (purchasePrice < 0 || salePrice < 0) {
    res.status(400);
    throw new Error('Price cant be negitive value');
  }

  // Create Product
  const product = await Product.create({
    user: req.user.id,
    name,
    sku,
    category,
    quantity,
    purchasePrice,
    salePrice,
    description,
    image: req.file,
    color,
    type,
    createdAt: getCurDate(),
  });

  res.status(201).json(product);
});

// Get all Products
const getProducts = asyncHandler(async (req, res) => {
  const products = await Product.find({ user: req.user.id }).sort('-createdAt');
  res.status(200).json(products);
});

// Get single product
const getProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  // if product doesnt exist
  if (!product) {
    res.status(404);
    throw new Error('Product not found');
  }
  // Match product to its user
  if (product.user.toString() !== req.user.id) {
    res.status(401);
    throw new Error('User not authorized');
  }
  res.status(200).json(product);
});

// Delete Product
const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);

  if (!product) {
    res.status(404);
    throw new Error('Product not found');
  }

  if (product.user.toString() !== req.user.id) {
    res.status(401);
    throw new Error('User not authorized');
  }

  let trashedUser = await ProductTrash.findOne({
    user: req.user.id,
  });

  if (!trashedUser) {
    trashedUser = await ProductTrash.create({
      user: req.user.id,
      productTrash: [],
    });
  }

  // Check if product already exists in trash
  const alreadyInTrash = trashedUser.productTrash.some(
    (item) => item._id.toString() === product._id.toString()
  );

  if (!alreadyInTrash) {
    trashedUser.productTrash.push(product);
    await trashedUser.save();
  }

  await product.deleteOne();

  res.status(200).json({
    message: alreadyInTrash
      ? 'Product was already in trash and has been deleted.'
      : 'Product moved to trash and deleted.',
  });
});
// Update Product
const updateProduct = asyncHandler(async (req, res) => {
  const { name, category, quantity, purchasePrice, salePrice, color, type, description } = req.body;
  console.log('req', req.file);

  // Validation;
  if (
    !name ||
    !category ||
    !quantity ||
    !description ||
    !color ||
    !type ||
    !purchasePrice ||
    !salePrice
  ) {
    res.status(400);
    throw new Error('Please fill in all fields');
  }

  const { id } = req.params;

  const product = await Product.findById(id);

  // if product doesnt exist
  if (!product) {
    res.status(404);
    throw new Error('Product not found');
  }
  // Match product to its user
  if (product.user.toString() !== req.user.id) {
    res.status(401);
    throw new Error('User not authorized');
  }

  // Update Product
  const updatedProduct = await Product.findByIdAndUpdate(
    { _id: id },
    {
      name,
      category,
      quantity,
      purchasePrice,
      salePrice,
      description,
      image: req.file ? req.file : product.image,
      color,
      type,
    },
    {
      new: true,
      runValidators: true,
    }
  );

  res.status(200).json(updatedProduct);
});

const saleProduct = asyncHandler(async (req, res) => {
  const {
    name,
    sku,
    category,
    purchasePrice,
    color,
    type,
    description,
    quantity,
    unitPrice,
    totalPrice,
    image,
  } = req.body;

  const { id } = req.params;

  const qty = Number(quantity);
  const price = Number(unitPrice);

  const trashList = await saleListModel.findOne({
    user: req.user.id,
  });

  const saleTrashtemFound = trashList?.saleTrash?.find((item) => item._id.toString() === id);

  const product = await Product.findById(id);

  // if product doesn't exist
  if (!product && !saleTrashtemFound) {
    res.status(404);
    throw new Error('Sale not found');
  }

  if (saleTrashtemFound) {
    const createdSale = await saleModel.create({
      user: req.user.id,
      purchaseId: saleTrashtemFound.purchaseId,
      name,
      sku,
      category,
      purchasePrice,
      color,
      type,
      description,
      quantity: qty,
      unitPrice: price,
      totalPrice,
      image,
      createdAt: getCurDate(),
    });

    let foundedSaleList = await saleListModel.findOne({
      user: req.user.id,
    });

    if (!foundedSaleList) {
      foundedSaleList = await saleListModel.create({
        user: req.user.id,
        saleProductsList: [],
        saleTrash: [],
      });
    }

    foundedSaleList.saleProductsList.push(createdSale);
    await foundedSaleList.save();

    const saleTrashFound = foundedSaleList.saleTrash.filter((item) => item._id.toString() !== id);

    await saleListModel.findOneAndUpdate(
      { user: req.user.id },
      { $set: { saleTrash: saleTrashFound } },
      { new: true }
    );
  } else {
    // Match product to its user
    if (product.user.toString() !== req.user.id) {
      res.status(401);
      throw new Error('User not authorized');
    }

    if (product.quantity <= 0) {
      res.status(404);
      throw new Error('Product does not available');
    }

    if (qty > product.quantity) {
      res.status(404);
      throw new Error(`available stock ${product.quantity}`);
    }

    if (price <= 0) {
      res.status(404);
      throw new Error("price can't be negative");
    }

    // Update Product
    const updatedProduct = await Product.findByIdAndUpdate(
      id,
      {
        quantity: product.quantity - qty,
      },
      {
        new: true,
      }
    );

    // Save sale
    const createdSale = await saleModel.create({
      user: req.user.id,
      purchaseId: updatedProduct._id,
      name,
      sku,
      category,
      quantity: qty,
      unitPrice: price,
      totalPrice,
      purchasePrice,
      color,
      type,
      description,
      image,
      createdAt: getCurDate(),
    });

    let foundedSaleList = await saleListModel.findOne({
      user: req.user.id,
    });

    if (!foundedSaleList) {
      foundedSaleList = await saleListModel.create({
        user: req.user.id,
        saleProductsList: [],
        saleTrash: [],
      });
    }

    foundedSaleList.saleProductsList.push(createdSale);
    await foundedSaleList.save();
  }

  res.status(200).json('Operation Successful');
});

module.exports = {
  createProduct,
  getProducts,
  getProduct,
  deleteProduct,
  updateProduct,
  saleProduct,
};
