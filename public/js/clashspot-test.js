const button=document.querySelector('#probe'),result=document.querySelector('#result');
button.addEventListener('click',async()=>{
    button.disabled=true;result.textContent='Verbindung wird geprüft …';
    try{
        const response=await fetch('/api/diagnostics/clashspot',{method:'POST',headers:{'X-Requested-With':'fetch'},cache:'no-store'});
        const body=await response.json();
        result.textContent=JSON.stringify({httpStatus:response.status,...body},null,2);
    }catch{result.textContent='Verbindung zur Preview fehlgeschlagen.';}
});
