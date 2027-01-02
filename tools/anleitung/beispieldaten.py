"""Erfundene Beispieldaten für die Bildschirmfotos der Bedienungsanleitung.
Keine echten Namen, Adressen oder Konten eintragen! Rückgabe: S (Datenbank), U (Anmeldungen)."""
import base64, hashlib, io, itertools, json, os, random, re
import datetime as dt
from PIL import Image, ImageDraw, ImageFont
WURZEL = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

def schrift(g, fett=True):
    p = '/usr/share/fonts/truetype/dejavu/DejaVuSans' + ('-Bold' if fett else '') + '.ttf'
    return ImageFont.truetype(p, g)
def jpeg(im):
    b = io.BytesIO(); im.save(b, 'JPEG', quality=82)
    return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()
def plakat(titel, datum, verein, farbe):
    im = Image.new('RGB', (620, 877), 'white'); x = ImageDraw.Draw(im)
    x.rectangle((0, 0, 620, 170), fill=farbe)
    x.text((310, 60), 'EINLADUNG', font=schrift(46), fill='white', anchor='mm')
    x.text((310, 122), verein, font=schrift(24), fill='white', anchor='mm')
    x.multiline_text((310, 300), titel, font=schrift(40), fill='#222', anchor='mm', align='center')
    x.text((310, 430), datum, font=schrift(28), fill=farbe, anchor='mm')
    for i, z in enumerate(['Beginn: 09:00 Uhr', 'Startgeld: 40 €', 'Modus: 9 Mannschaften', 'Meldung: telefonisch']):
        x.text((310, 520 + i * 46), z, font=schrift(23, False), fill='#333', anchor='mm')
    x.ellipse((250, 725, 370, 845), fill=farbe); x.ellipse((290, 765, 330, 805), fill='white')
    return jpeg(im)
def foto(text, farbe, w=900, h=600):
    im = Image.new('RGB', (w, h), farbe); x = ImageDraw.Draw(im); x.rectangle((0, h * .62, w, h), fill='#9fb4c4')
    for i in range(4):
        l = w * (.16 + .19 * i)
        x.ellipse((l, h * .24, l + 70, h * .24 + 70), fill='#e9c9a8'); x.rounded_rectangle((l - 15, h * .24 + 75, l + 85, h * .70), 18, fill='#a01219')
    x.text((w / 2, h * .88), text, font=schrift(30), fill='#223', anchor='mm'); return jpeg(im)
def firma(text, w=960, h=540):
    im = Image.new('RGB', (w, h), '#e8e4d8'); x = ImageDraw.Draw(im); x.rectangle((30, 30, w - 30, h - 30), outline='#a01219', width=8)
    x.text((w / 2, h / 2), text, font=schrift(72), fill='#223', anchor='mm'); return jpeg(im)
def beispielbilder():
    return {'inv': [plakat('Winterturnier\nMänner', 'Sa. 16.01.2027', 'SV Beispieldorf', '#1d5f9e'), plakat('Mixed-Turnier', 'So. 24.01.2027', 'ESC Musterstadt', '#2c7a3f'),
                    plakat('Nachtturnier\nDuo', 'Fr. 12.02.2027', 'TSV Testhausen', '#7a2c6e'), plakat('Pokalturnier\nHerren', 'Sa. 06.03.2027', 'SC Musterbach', '#b3591a')],
            'own': [plakat('Neujahrsturnier', 'Sa. 09.01.2027', 'EC Wegscheid', '#a01219'), plakat('Damenturnier', 'So. 07.02.2027', 'EC Wegscheid', '#a01219')],
            'foto': [foto('Beispielfoto Mannschaft', '#5b7f9c'), foto('Beispielfoto Turnier', '#6d8a5e')], 'spons': [firma('Musterfirma'), firma('Beispiel Bau')]}
def jm_html():
    s = open(os.path.join(WURZEL, 'js', 'auswertung-teil-05.js'), encoding='utf-8').read()
    i = s.index('const JAHRESMEISTERSCHAFT_HTML'); return json.JSONDecoder().raw_decode(s[s.index('"', i):])[0]

now = int(dt.datetime.now().timestamp())
I=beispielbilder();T={'seconds':now-40,'nanoseconds':0}
iso=dt.datetime.now().isoformat()
N=['Muster Max','Beispiel Hans','Probe Karl','Tester Franz','Vorlage Josef','Exempel Peter','Schema Paul','Demo Anna','Muster Maria','Beispiel Eva','Probe Lisa','Tester Julia']
S={}
P={'admin':dict(email='admin@beispiel.de',name='Max Mustermann',admin=True),'wb':dict(email='info@beispiel.de',name='Informationssystem',whiteboard=True,shView=True,tp=True),
'u3':dict(email='kassier@beispiel.de',name='Kassier Muster',admin=False,fi=True,mv=True),'u4':dict(email='turnier@beispiel.de',name='Turnierleiter Muster',admin=False,tv=True,t=True,o=True)}
for k,v in P.items(): S['users/'+k]={'uid':k,'createdAt':iso,'updatedAt':iso,**v}
for i,(t,m) in enumerate([('Winterturnier SV Beispieldorf','2027-01'),('Mixed-Turnier ESC Musterstadt','2027-01'),('Nachtturnier TSV Testhausen','2027-02'),('Pokalturnier SC Musterbach','2027-03')]):
    S[f'tournamentInvitations/t{i}']={'id':f't{i}','month':m,'index':i%2,'name':t,'endDate':['2027-01-16','2027-01-24','2027-02-12','2027-03-06'][i],'data':I['inv'][i]}
for i,(t,m,e) in enumerate([('Neujahrsturnier','2027-01','2027-01-09'),('Damenturnier','2027-02','2027-02-07')]): S[f'ownTournamentInvitations/o{i}']={'id':f'o{i}','month':m,'index':0,'name':t,'endDate':e,'data':I['own'][i]}
ev=[('Vorstandssitzung','2027-01-05','19:00','Vereinsheim','Sitzung','',''),('Neujahrsturnier','2027-01-09','08:30','Stocksporthalle','Turnier als Ausrichter','',''),
('Winterturnier SV Beispieldorf','2027-01-16','09:00','Beispieldorf','Turnier','Herren','Muster Max'),('Meisterschaft Kreisliga','2027-01-23','08:00','Musterstadt','Meisterschaft','Herren','Beispiel Hans'),
('Mixed-Turnier ESC Musterstadt','2027-01-24','13:00','Musterstadt','Turnier','Mixed','Demo Anna'),('Vereinsfeier','2027-01-30','18:00','Vereinsheim','Feier','',''),('Nachtturnier Duo','2027-02-12','18:30','Testhausen','Turnier','Duo','Probe Karl')]
for i,(n,d,z,o,t,c,r) in enumerate(ev):
    pl=[r]+[x for x in N if x!=r][:3] if r else ['']*4
    if t=='Turnier' and c=='Duo': pl=[r,'Tester Franz','','']
    if n.startswith('Winter'): pl=['Muster Max','Beispiel Hans','Probe Karl','']
    if c=='Mixed': pl=['Demo Anna','Muster Maria','Exempel Peter','Schema Paul']
    S[f'tournamentPlanner/e{i}']=dict(id=f'e{i}',name=n,date=d,time=z,location=o,type=t,contestClass=c,reportedBy=r,players=pl,internal=False,updatedAt=iso)
for i,(n,l,p) in enumerate([('1. Mannschaft Herren','Bezirksoberliga',N[0:5]),('2. Mannschaft Herren','Kreisliga',N[2:7]),('Damen','Bezirksliga',N[7:12]),('Mixed','Kreisklasse',N[4:9]),('Senioren Ü60','Kreispokal',N[1:6]),('Jugend U16','Freundschaftsspiele',N[6:10])]):
    S[f'teams/team_{i}']=dict(type='team',id=f'm{i}',name=n,league=l,players=p,order=i)
    S[f'teams/ph_{i}']=dict(type='photo',id=f'ph{i}',teamId=f'm{i}',index=0,name='Foto',data=I['foto'][0])
S['news/n1']=dict(id='n1',title='Neujahrsturnier',text='Am 09.01. findet unser Neujahrsturnier statt. Helfer bitte in der Liste eintragen.',mode='static',active=True,showTitle=True)
S['news/n2']=dict(id='n2',title='Willkommen',text='Willkommen beim EC Wegscheid – Neujahrsturnier am 09.01.2027',mode='ticker',active=True,duration=18)
S['photos/a']=dict(type='album',month='all',name='Vereinsfotos',mode='slideshow',duration=5)
for i in range(2): S[f'photos/p{i}']=dict(type='photo',id=f'p{i}',month='all',index=i,name=f'Bild {i+1}',data=I['foto'][i])
S['sponsorPhotos/s0']=dict(type='photo',id='s0',month='all',index=0,name='Musterfirma',data=I['spons'][0])
S['appSettings/playerList']=dict(players=N,playerGenders={n:('w' if i>6 else 'm') for i,n in enumerate(N)},inactivePlayers=[],aliases={})
S['appSettings/navigation']=dict(baseUrl='',startseiteUrl='')
S['sensors/temperatures']=dict(halle=8.4,aussen=-1.6,vereinsheim=20.3,halle_luftfeuchte_prozent=68.0,aussen_luftfeuchte_prozent=84.0,vereinsheim_luftfeuchte_prozent=46.0,halle_batteriespannung_v=2.98,aussen_batteriespannung_v=2.91,vereinsheim_batteriespannung_v=3.01,updatedAt=T)
L={f'Bahn {b} Leuchte {l}':dict(an=b<3,helligkeit=100 if b<3 else 0,erreichbar=True) for b in range(1,5) for l in range(1,5)}
S['technik/lichtStatus']=dict(whiteboardSteuerung=True,leuchten=L,gruppen={f'licht{b}':dict(an=4 if b<3 else 0,gesamt=4) for b in range(1,5)},updatedAt=T,modus='',effekt='')
S['technik/stockTvStatus']=dict(anzeigen={'1':True,'2':True,'3':True,'4':False,'whiteboard':True},betrieb={'1':dict(inBetrieb=True,eingabeVorS=40,laufzeitS=3900,fernseher='an'),'2':dict(inBetrieb=True,eingabeVorS=95,laufzeitS=2700,fernseher=None),'3':dict(inBetrieb=False,eingabeVorS=None,laufzeitS=14*3600,fernseher='standby'),'4':None},updatedAt=T)
S['technik/whiteboardStatus']=dict(zuletztAktiv=T,gestartetAm=(now-7200)*1000,sichtbar=True,modus='angemeldet')
def g(n,typ,b,w):return dict(name=n,bahn=b,online=True,an=True,leistung=w,spannung=231.0,temperatur=24.0,heuteKwh=round(w*.0012,2),monatKwh=round(w*.02,1),jahrKwh=round(w*.02,1),betriebHeuteMin=60 if w else 0,betriebMonatMin=600 if w else 0,anSeit=None,problem='',typ=typ,ohneStromMin=0,dauerlaufMin=20)
G={f'ir{b}':g(f'Infrarotheizung Bahn {b}','heizung',b,2480.0 if b==1 else 0.0) for b in range(1,5)}
for i,n in enumerate(['Kühlschrank 1','Kühlschrank 2','Gefrierschrank groß','Gefrierschrank klein']): G[f'v{i}']=g(n,'verbraucher',None,85.0)
for i,(n,w) in enumerate([('Lüftung Anbau',67.0),('Lüftung Theke',6.0)]): G[f'l{i}']=dict(g(n,'verbraucher',None,w),art='lueftung')
S['technik/homematicStatus']=dict(raeume={'anbau':dict(ist=19.5,soll=20.0),'kueche':dict(ist=18.0,soll=18.0),'toiletten':dict(ist=15.5,soll=16.0),'theke':dict(ist=20.5,soll=21.0)},geraete=dict(gesamt=9,nichtErreichbar=[],batterieLeer=[]),kontakte=[dict(name='Eingangstür',offen=False,gekippt=False,erreichbar=True),dict(name='Küchentür',offen=False,gekippt=False,erreichbar=True)],updatedAt=T)
S['technik/shellyStatus']=dict(geraete=G,summe=dict(leistung=2480.0,heuteKwh=2.98,monatKwh=49.6,jahrKwh=49.6,laufend=1,online=4,gesamt=4),verbraucher=dict(leistung=340.0,heuteKwh=.41,monatKwh=6.8,jahrKwh=6.8,online=4,gesamt=4),zeitschalter='ein',monat='2026-12',tagImMonat=25,verlauf={'2026-12':49.6},verlaufVerbraucher={'2026-12':6.8},hinweis='',fenster={'f01':dict(name='Fenster Vereinslokal 1',offen=False,winkel=0,batterie=100,zuletzt=(now-600)*1000,gateway='Kühlschrank Küche',zustand='zu',statistik=dict(heuteN=2,heuteS=840,monatN=31,monatS=27300,jahrN=31,jahrS=27300,laengsteS=5400,laengsteAm=(now-6*86400)*1000,letzteAuf=(now-4000)*1000,letzteZu=(now-3400)*1000,offenSeit=None)),'f02':dict(name='Fenster Vereinslokal 2',offen=True,winkel=11,batterie=97,zuletzt=(now-300)*1000,gateway='Kühlschrank Küche',zustand='gekippt',statistik=dict(heuteN=1,heuteS=1500,monatN=12,monatS=61200,jahrN=12,jahrS=61200,laengsteS=14400,laengsteAm=(now-3*86400)*1000,letzteAuf=(now-1500)*1000,letzteZu=(now-90000)*1000,offenSeit=(now-1500)*1000)),'f03':dict(name='Fenster Vereinslokal 3',offen=False,winkel=0,batterie=99,zuletzt=(now-900)*1000,gateway='Kühlschrank Küche',zustand='zu'),'f04':dict(name='Terrassentür Vereinslokal',offen=False,winkel=0,batterie=100,zuletzt=(now-1200)*1000,gateway='Kühlschrank Küche',zustand='zu',statistik=dict(heuteN=14,heuteS=610,monatN=203,monatS=9800,jahrN=203,jahrS=9800,laengsteS=1260,laengsteAm=(now-2*86400)*1000,letzteAuf=(now-1300)*1000,letzteZu=(now-1240)*1000,offenSeit=None))},fensterOffen=1,updatedAt=T)
S['technik/strompreis']=dict(centProKwh=36)
S['statistik/oeffnung-2026']=dict(jahr=2026,tage={f'2026-12-{d:02d}':dict(m=180) for d in range(16,24)},offeneTage=8,stunden=24.0,offenAbMinuten=15,updatedAt=T)
S['smartphoneAnmeldung/mitglieder']=dict(members=[dict(name=n,alias=('a'*32 if i==0 else f'{i:032x}')) for i,n in enumerate(N)])
S['smartphoneBetrieb/wettbewerbe']=dict(duoCup=True,frauencup=True,montagsSolo=True,jahresmeisterschaft=True)
S['smartphoneBetrieb/soloPyramide']=S['smartphoneBetrieb/soloPyramideFrauen']=dict(aktiv=True)
def b(d,r,f,t,m,w,h=[],gg=[]):return dict(date=d,resource=r,timeFrom=f,timeTo=t,mode=m,bookedBy=w,homeTeam=h,guestTeam=gg)
S['reservierungMigration/buchungen_20261112']=dict(list=[b('2026-12-25','Bahn 1','14:00','16:00','Training','Muster Max'),b('2026-12-25','Bahn 2','14:00','16:00','Training','Beispiel Hans'),b('2026-12-26','Bahn 3','18:00','20:00','Duo Cup','Probe Karl',['Probe Karl','Tester Franz'],['Vorlage Josef','Schema Paul']),b('2026-12-27','Vereinsheim','10:00','13:00','Feier','Demo Anna'),b('2026-12-28','Bahn 1','19:00','21:00','Training','Exempel Peter')])
mem=[dict(id=f'm{i}',lastName=n.split()[0],firstName=n.split()[1],birthDate=f'{1955+i*4}-{(i%12)+1:02d}-{(i*2)%27+1:02d}',memberSince=f'{1990+i*2}-01-01') for i,n in enumerate(N)]
S['ecw/publicMembers']=dict(members=mem,passes=[],users=[],sponsors=[],settings={},dataVersion=5)
S['ecw/state']=dict(members=mem,passes=[],users=[],sponsors=[],settings={},dataVersion=5)
for i,(n,d,m) in enumerate([('Neujahrsturnier','2027-01-09',9),('Damenturnier','2027-02-07',10)]):
    S[f'liveStartlisten/l{i}']=dict(turnierId=f'l{i}',name=n,datum=d,uhrzeit='08:30',maxMannschaften=m,entries=[dict(nr=k+1,verein=v,name=v) for k,v in enumerate(['SV Beispieldorf','ESC Musterstadt','TSV Testhausen','SC Musterbach','EC Probeheim','FC Vorlage'][:6-i*2])])
U={'admin':dict(uid='admin',email='admin@beispiel.de',displayName='Max Mustermann'),'wb':dict(uid='wb',email='info@beispiel.de'),'member':dict(uid='ecw-mobile-'+'a'*32,email='m0@beispiel.de',displayName='Muster Max')}
JM=json.loads(__import__('re').search(r'<script[^>]*id="data"[^>]*>(.*?)</script>',jm_html(),16).group(1))
# ---------- Erweiterung für die vollständige Anleitung ----------
import hashlib,base64,itertools,random
random.seed(4)
def cup(name,teams,groups,done):
    g={}
    for gi in range(groups):
        ts=[dict(id=i+1,name=t) for i,t in enumerate(teams) if i%groups==gi];m={};k=0
        for a,b_ in itertools.combinations(ts,2):
            k+=1;d=k<=done;x,y=random.randint(8,24),random.randint(6,22)
            if x==y:x+=2
            games=[dict(a=x//2,b=y//2),dict(a=x-x//2,b=y-y//2)] if d else []
            m[f'm_{gi}_{k}']=dict(teamA=a['id'],teamB=b_['id'],games=[],pointsA=(2 if x>y else 0) if d else 0,pointsB=(0 if x>y else 2) if d else 0,stocksA=x if d else 0,stocksB=y if d else 0,completed=d,leg='Hinrunde',**(dict(completedAt=f'2026-12-{10+k:02d}T19:00:00') if d else {}))
        g[f'group_{gi+1}']=dict(name='Gruppe 1' if groups==1 else f'Gruppe {"AB"[gi]}',teams=ts,matches=m)
    return dict(name=name,groupCount=groups,advancing=2,totalSets=2,hasKo=True,hasReturnLeg=False,groups=g,history=[])
D=['Muster Max / Beispiel Hans','Probe Karl / Tester Franz','Vorlage Josef / Exempel Peter','Schema Paul / Muster Otto','Beispiel Fritz / Probe Emil','Tester Kurt / Vorlage Ernst','Exempel Rudi / Schema Willi','Muster Georg / Probe Toni']
F=['Demo Anna / Muster Maria','Beispiel Eva / Probe Lisa','Tester Julia / Vorlage Rosa','Exempel Karin / Schema Petra']
S['turnierauswertung/cup']=dict(tournaments={'t_1':cup('Duo Cup 2026/27',D,2,4),'t_2':cup('Frauencup 2026/27',F,1,4)},updatedAt=iso)
S['turnierauswertung/jahresmeisterschaft']=dict(state=dict(JM,seasonYear=2027,title='Zielschießen Jahresmeisterschaft 2026/2027',players=[dict(n=n,r=[[60+i*3%17,55+i*5%23,70-i*2,64+i],([62+i,58+i*2,66,61] if i%2 else None),None,None,None,None],t=[iso,iso if i%2 else None,None,None,None,None]) for i,n in enumerate(N[:8])],startgeld=N[:8],archives=[]))
S['soloPyramide/state']=dict(players=(N[:7]+['Muster Otto','Probe Emil','Tester Kurt']+['FREI']*60)[:55],hist=[],challengerLocks={},opponentLocks={},fixedChallenges=[dict(challenger='Tester Franz',opponent='Probe Karl',status='fixed',createdAt=now*1000,date=now*1000)],vacations={},currentMaxPlayers=15)
S['soloPyramide/frauen']=dict(players=(N[7:12]+['Vorlage Rosa']+['FREI']*60)[:55],hist=[],challengerLocks={},opponentLocks={},fixedChallenges=[],vacations={},currentMaxPlayers=10)
M9=[dict(name=n,paid=i%2==0) for i,n in enumerate(N[:7]+['Muster Otto','Probe Emil'])]
S['turnierauswertung/montagsSolo']=dict(title='Montags Solo',fee=10,time='19:00',location='Vereinsheim',rounds=dict(v1=dict(key='v1',date='2027-01-11',players=M9,result=None,reserves=['Tester Kurt']),v2=dict(key='v2',date='2027-01-18',players=M9[:4],result=None,reserves=[]),v3=dict(key='v3',date='2027-01-25',players=[],result=None,reserves=[])),finale=dict(key='finale',date='2027-02-01',slots=[],players=[],result=None),plannerIds={},archive=[])
V=['SV Beispieldorf','ESC Musterstadt','TSV Testhausen','SC Musterbach','EC Probeheim','FC Vorlage','SV Exempel','ESV Schema']
for i,v in enumerate(V): S[f'vereine/v{i}']=dict(name=v,ansprechpartner=N[i],strasse=f'Musterweg {i+1}',plz='00000',ort=v.split()[1],email=f'verein{i+1}@beispiel.de',telefon='0000 / 123456',region='Kreis Muster',land='Deutschland',kreis='Kreis Muster')
for i,(n,d,k,mx) in enumerate([('Neujahrsturnier','2027-01-09','Herren',9),('Damenturnier','2027-02-07','Damen',10),('Sommerturnier','2027-07-17','Herren',15)]):
    S[f'turniere/tu{i}']=dict(name=n,datum=d,uhrzeit='08:30',meldeUhrzeit='08:00',ort='Stocksporthalle Wegscheid',veranstalter='EC Wegscheid',kategorie=k,maxMannschaften=mx,startgeld=40,status='aktiv',meldeschluss='2027-01-05')
    for j,v in enumerate(V[:7-i*3]): S[f'meldungen/me{i}_{j}']=dict(turnierId=f'tu{i}',vereinId=f'v{j}',vereinName=v,teamZusatz='',anmeldedatum='2026-12-1'+str(j),angemeldetPer=['E-Mail','Telefon'][j%2])
def bk(i,d,art,kat,k,bt,t):return dict(id=f'b{i}',d=d,art=art,k=k,zk='',kat=kat,betrag=bt,beleg=f'{i:03d}',text=t,ust=0)
E_=[('e1','Mitgliedsbeiträge','ideell',0),('e2','Spenden','ideell',0),('e3','Startgelder/Turniere','zweck',0),('e4','Einnahmen Getränkeverkauf','wirt',19),('e5','Bandenwerbung','wirt',19)]
A_=[('a1','Startgelder Meisterschaft u. Turniere','zweck',0),('a5','Ehrungen','ideell',0),('a8','Getränkeeinkauf','wirt',19),('a10','Strom','verm',0),('a14','Telefon und Internet','verm',0)]
S['finanzen/state']=dict(revision=1,updatedAt=T,data=dict(v=1,demo=False,konten=[dict(id='spk',name='Konto Bank A'),dict(id='rb',name='Konto Bank B')],kat=[dict(id=a,name=b_,art='E',sph=c,ust=d) for a,b_,c,d in E_]+[dict(id=a,name=b_,art='A',sph=c,ust=d) for a,b_,c,d in A_],anf={'2026':dict(bar=250,spk=4200,rb=1800)},
 b=[bk(1,'2026-01-15','E','e1','spk',2400,'Mitgliedsbeiträge 2026'),bk(2,'2026-01-20','A','a10','spk',173,'Abschlag Strom'),bk(3,'2026-02-07','E','e3','bar',360,'Startgelder Winterturnier'),bk(4,'2026-02-08','A','a8','bar',214.5,'Getränke Winterturnier'),bk(5,'2026-03-12','E','e2','rb',500,'Spende Musterfirma'),bk(6,'2026-05-02','E','e5','spk',300,'Bandenwerbung Musterfirma'),bk(7,'2026-07-18','E','e4','bar',820,'Getränkeverkauf Sommerturnier'),bk(8,'2026-11-28','A','a5','bar',145,'Ehrungen Jahresfeier')],
 vl=[dict(id='v1',name='Telefon',kat='a14',k='spk',betrag=34.9,r='M',ab='2027-01'),dict(id='v2',name='Strom',kat='a10',k='spk',betrag=173,r='M',ab='2027-01')],budget={},log=[]))
ev2=lambda d,t,tm,f,h:dict(id='x'+d,date=d,title=t,type='Turnier',teams=tm,prizes='Sachpreise',prizeCost=180,sponsorPrize=100,startFee=f,otherIncome=260,food='Grillstation, Getränke',expenses=[dict(type='Speisen',amount=120)],helpers=h)
S['turnierWirtschaftlichkeit/state']=dict(revision=1,data=dict(events={'2026':[ev2('2026-01-10','Neujahrsturnier',9,360,{'Schiedsrichter':[N[0]],'Ausschank':[N[1],N[8]]}),ev2('2026-07-18','Sommerturnier',15,600,{'Auswertung':[N[2]],'Bedienung':[N[9]]})],'2025':[ev2('2025-07-19','Sommerturnier',13,520,{})]},sponsors={'2026':[dict(date='2026-07-01',name='Musterfirma',description='Sommerturnier',kind='Geldspende',amount=100)],'2025':[]},extra={'2026':0,'2025':0}))
for i,m in enumerate(mem):
    m.update(address=f'Musterweg {i+1}',zip='00000',city='Musterstadt',phone='0000 / 123456',email=f'mitglied{i+1}@beispiel.de',gender='m' if i<7 else 'w')
ps=[dict(id=i+1,memberId=m['id'],lastName=m['lastName'],firstName=m['firstName'],birthDate=m['birthDate'],passportGroup='Herren' if i<7 else 'Damen',passportNo=f'P-{1000+i}',passportExpiry='2028-12-31') for i,m in enumerate(mem[:9])]
S['ecw/state']=dict(members=mem,passes=ps,users=[],sponsors=[dict(id=1,company='Musterfirma GmbH',contact='Max Mustermann',address='Musterstraße 1',zip='00000',city='Musterstadt',country='Deutschland',phone='0000 / 1234',email='firma@beispiel.de',amountNet=252.1,vatRate=19,amountGross=300,paymentMethod='invoice',contractDate='2026-01-01'),dict(id=2,company='Beispiel Bau',contact='Hans Beispiel',address='Beispielweg 3',zip='00000',city='Beispieldorf',country='Österreich',amountNet=200,vatRate=0,amountGross=200,paymentMethod='invoice')],settings={},dataVersion=5)
S['ecw/publicMembers']=dict(members=mem,passes=ps,users=[],sponsors=[],settings={},dataVersion=5)
for i in range(3): S[f'pressReports/z{i}']=dict(id=f'z{i}',month='__alle__',index=i,name=f'Bericht {i+1}',data=I['foto'][i%2])
S['werbung/status']=dict(aktiv=True,bahnen=[1,2],modus='einzeln',wechselSek=20,fussText='EC Wegscheid',geaendertVon='admin',geaendert=T)
S['werbung_medien/w1']=dict(typ='bild',name='Musterfirma',src=I['spons'][0],dauer=15,aktiv=True,reihenfolge=1)
S['werbung_medien/w2']=dict(typ='bild',name='Beispiel Bau',src=I['spons'][1],dauer=15,aktiv=True,reihenfolge=2)
for k in (1,2): S[f'werbung_anzeigen/bahn{k}']=dict(bahn=k,zuletzt=T)
S['begruessung/state']=dict(aktiv=False,aktuell=None,vorlagen=[])
R_=lambda n,s,i_,so:dict(name=n,ist=i_,soll=so,feuchte=45,online=True,fensterOffen=False)
S['technik/onedriveStatus']=dict(bereit=True,ziel='EC Wegscheid',updatedAt=T)
S['adminChecklists/state']=dict(topics=[dict(id='1',title='Bahn 2: Lampe tauschen',description='Ersatzlampe liegt im Lager.',status=0),dict(id='2',title='Getränke bestellen',description='Für das Neujahrsturnier.',status=2),dict(id='3',title='Schaukasten aufräumen',description='',status=3)],tests=[dict(id='4',title='Fenster und Türen zählen',description='Jedes Fenster einmal öffnen und schließen.',status=0)])
bl=I['foto'][1].split(',')[1]
S['whatsappEingang/wa'+'0'*18]=dict(name='Bild 1.jpg',mime='image/jpeg',groesse=len(bl),teile=1,aufgenommen='2026-12-24T18:00:00',eingang=T);S['whatsappEingang/wa'+'0'*18+'/blocks/0']=dict(data=bl)
del S['news/n2'];S['appSettings/startseite']=dict(updatedAt=iso,updatedBy='admin@beispiel.de',config=dict(wlan=dict(ssid='Gast-WLAN',**{'pass':'Beispiel1234'}),internActive=dict(montagsSolo=True)))
for i in range(2):
    for e in S[f'liveStartlisten/l{i}']['entries']: e.update(vereinName=e['name'],teamZusatz='',anmeldedatum='2026-12-10')
S['appSettings/druckdokumente']=dict(categories=[dict(id='verein',title='Vereinsdokumente'),dict(id='turnier',title='Turnierunterlagen'),dict(id='formulare',title='Formulare')],files=[dict(id='abcdefgh01',title='Mitgliedsantrag',category='formulare',chunks=1,parts=1,name='Mitgliedsantrag.pdf',size=1000),dict(id='abcdefgh02',title='Vereinssatzung',category='verein',chunks=1,parts=1,name='Satzung.pdf',size=1000)],printer='Drucker Halle',paper='A4',note='')

# Reservierungen kommen in der App aus der Server-Funktion (nachbau.js), der alte Importbestand bleibt leer
S['nachbau/buchungen'] = S['reservierungMigration/buchungen_20261112']
S['reservierungMigration/buchungen_20261112'] = dict(list=[])
EINST = dict(roundAge=50, fee=16, ageU14Max=13, ageU16Max=15, ageU19Max=18, ageU23Max=22, ageSeniorMin=60, ageCutoff='01/01', birthdayUpcomingMonths=1, roundBirthdayMode='future', showAZ=True, showMemberSince=True, showBirthDate=True, showAddress=True, showContact=False, showCountryCode=False, showBankButton=False)
for k in ('ecw/state', 'ecw/publicMembers'): S[k]['settings'] = dict(EINST)
