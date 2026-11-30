const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),ts=require('typescript');
function setup(){
 const files=new Map();let downloads=0,fail=false;
 class Directory{constructor(...parts){this.uri=parts.map(p=>p.uri||p).join('/')}create(){}}
 class File{constructor(...parts){this.uri=parts.map(p=>p.uri||p).join('/')}get exists(){return files.has(this.uri)}textSync(){return files.get(this.uri)}async write(value){files.set(this.uri,value)}delete(){files.delete(this.uri)}static async downloadFileAsync(uri,file){downloads++;if(fail)throw Error('offline');files.set(file.uri,'image');return file}}
 const exports={};
 const code=ts.transpileModule(fs.readFileSync('src/api/profilePhotoCache.native.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
 new Function('require','exports',code)(()=>({File,Directory,Paths:{cache:'cache'}}),exports);
 return {api:exports,files,downloads:()=>downloads,setFail:()=>fail=true};
}
const uri='https://bucket.example/users/a/photo.jpg?X-Amz-Signature=old';
test('same account reuses local photo across signed URL renewal without another download',async()=>{
 const {api,downloads}=setup();
 const local=await api.cacheProfilePhoto('a',uri);
 assert.match(local,/^cache\//);
 const renewed=uri.replace('old','new');
 assert.equal(api.getCachedProfilePhoto('a',renewed),local);
 assert.equal(await api.cacheProfilePhoto('a',renewed),local);
 assert.equal(downloads(),1);
});
test('different accounts, replaced photos, and version changes cannot reuse the old photo',async()=>{
 const {api}=setup();await api.cacheProfilePhoto('a',uri);
 for(const [account,url] of [['b',uri],['a',uri.replace('photo.jpg','new.jpg')],['a',uri+'&versionId=2']])assert.equal(api.getCachedProfilePhoto(account,url),url);
 assert.equal(api.getCachedProfilePhoto('a',''),'');
});
test('failed download and evicted or invalid cache safely fall back to current server URL',async()=>{
 const {api,files,setFail}=setup();
 const local=await api.cacheProfilePhoto('a',uri);files.delete(local);
 assert.equal(api.getCachedProfilePhoto('a',uri),uri);
 setFail();assert.equal(await api.cacheProfilePhoto('a',uri),uri);
});
test('concurrent requests share one download and failed displayed cache can be invalidated',async()=>{
 const {api,downloads}=setup();const [a,b]=await Promise.all([api.cacheProfilePhoto('a',uri),api.cacheProfilePhoto('a',uri)]);
 assert.equal(a,b);assert.equal(downloads(),1);
 api.forgetProfilePhoto('a',uri);assert.equal(api.getCachedProfilePhoto('a',uri),uri);
});
