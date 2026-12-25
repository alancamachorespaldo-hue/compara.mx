# python fonemas.py guion.json salida.json carpeta-espeak
# guion.json -> fonemas (espeak-ng, español latinoamericano), una línea por escena
import sys,json,re,ctypes;sys.path.insert(0,sys.argv[3]);sys.stdout.reconfigure(encoding='utf8')
import espeakng_loader as L
e=ctypes.CDLL(L.get_library_path());e.espeak_TextToPhonemes.restype=ctypes.c_char_p
assert e.espeak_Initialize(2,0,str(L.get_data_path()).encode(),0)>0
assert e.espeak_SetVoiceByName(b'es-419')==0
def f(t):
    b=ctypes.c_char_p(t.encode());o=[]
    while b.value: o.append(e.espeak_TextToPhonemes(ctypes.byref(b),1,0x02).decode())
    return ' '.join(o).strip()
r={}
for i,*fr in json.load(open(sys.argv[1],encoding='utf8')):
    o=''
    for p in re.split(r'([;:,.!?¡¿—…]+)',' '.join(fr)):
        o+= p if re.fullmatch(r'[;:,.!?¡¿—…]+',p) else ((' ' if p[:1]==' ' else '')+f(p.strip()) if p.strip() else p)
    r[i]=o.strip()
json.dump(r,open(sys.argv[2],'w',encoding='utf8'),ensure_ascii=False,indent=1)
