// Extra webpack settings for the bundled PDF.js library (lib/pdf.min.js),
// which contains code paths for Node.js that are never used in the browser.
module.exports = {
  resolve: {
    fallback: {
      canvas: false,
      fs: false,
      http: false,
      https: false,
      url: false,
      zlib: false,
      "path2d-polyfill": false,
    },
  },
  module: {
    // The prebuilt library doesn't need parsing for imports
    noParse: /[\\/]lib[\\/]pdf(\.worker)?\.min\.js$/,
  },
};
