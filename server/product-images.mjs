import sharp from 'sharp';

// Fully decode the image, bound its pixels, and verify the declared MIME type.
export async function validateImage(bytes, type) {
 const fail = () => Object.assign(new Error('Choose a valid JPEG, PNG or WebP image under 8 MB (maximum 25 megapixels).'), {status:422});
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>8*1024*1024)throw fail();
 try {
  const decoder=sharp(bytes,{limitInputPixels:25_000_000,failOn:'warning'});
  const metadata=await decoder.metadata();
  if(type!==({jpeg:'image/jpeg',png:'image/png',webp:'image/webp'})[metadata.format] || !metadata.width || !metadata.height || (metadata.pages||1)>1)throw fail();
  await decoder.stats();
 } catch {throw fail();}
}
