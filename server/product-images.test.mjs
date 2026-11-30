import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { validateImage } from './product-images.mjs';

test('valid JPEG, PNG and WebP decode and match their declared MIME type',async()=>{
 for(const [format,mime] of [['png','image/png'],['jpeg','image/jpeg'],['webp','image/webp']]) {
  const image=await sharp({create:{width:2,height:2,channels:3,background:'#16824e'}})[format]().toBuffer();
  await validateImage(image,mime);
  await assert.rejects(validateImage(image,'image/gif'),e=>e.status===422);
  await assert.rejects(validateImage(image.subarray(0,12),mime),e=>e.status===422);
 }
});
test('reject forged image signatures, empty files and oversized files',async()=>{
 for(const data of [Buffer.alloc(0),Buffer.alloc(8*1024*1024+1),Buffer.from([255,216,255,1,2,3,255,217]),Buffer.from('not an image')])
  await assert.rejects(validateImage(data,'image/jpeg'),e=>e.status===422);
});
