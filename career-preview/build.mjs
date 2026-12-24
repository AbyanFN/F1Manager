import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const options={absWorkingDir:process.cwd(),bundle:true,minify:true,write:false,target:'es2020'}
const game=await build({...options,entryPoints:['mobile.js'],outfile:'game.js',define:{localStorage:'sessionStorage','import.meta':JSON.stringify({url:'https://preview.local/'})}})
const asset=ext=>game.outputFiles.find(f=>f.path.endsWith(ext)).text
const gameHtml=readFileSync('../index.html','utf8')
 .replace('<html lang="id">','<html lang="id" class="mobile-preview">')
 .replace('</head>',()=>'<style>'+asset('.css')+'</style></head>')
 .replace('<script type="module" src="/src/main.ts"></script>',()=>'<script>'+asset('.js').replaceAll('</script>', '<\\/script>')+'</script>')
const {outputFiles}=await build({...options,entryPoints:['menu.js'],define:{__GAME_HTML__:JSON.stringify(Buffer.from(gameHtml).toString('base64'))}})
const html=readFileSync('layout.html','utf8').replace('/*APP*/',()=>outputFiles[0].text.replaceAll('</script>', '<\\/script>'))
writeFileSync('../CareerPreview.html',html)
writeFileSync('../GameMenu.html',html.replace('<header>','<body data-demo><header>'))

