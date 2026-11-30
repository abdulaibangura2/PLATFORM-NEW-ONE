const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const getTransformOptions = config.transformer.getTransformOptions;

// Evaluate screen modules when first used, instead of all at app startup.
config.transformer.getTransformOptions = async (...args) => {
  const options = await getTransformOptions(...args);
  return {
    ...options,
    transform: { ...options.transform, inlineRequires: true },
  };
};

module.exports = config;
