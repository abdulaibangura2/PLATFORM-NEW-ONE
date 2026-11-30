// Keep the existing check entry point, using the shared API and real storage test.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const python=path.join(root,'fastapi-backend','.venv',process.platform==='win32'?'Scripts':'bin',process.platform==='win32'?'python.exe':'python');
const result=spawnSync(python,['-m','pytest','tests/test_product_storage_live.py','-q','-p','no:cacheprovider'],{
 cwd:path.join(root,'fastapi-backend'),stdio:'inherit',windowsHide:true,env:{...process.env,RUN_STORAGE_TESTS:'1'}
});
if(result.error)console.error('Could not start the product check. Set up fastapi-backend/.venv first.');
process.exit(result.status??1);
