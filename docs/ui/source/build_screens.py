"""Builds screens.html: HTML replicas of the current BeachTeams screens (390x844, iPhone 13/14 safe areas).
Values mirror app/src/constants/theme.ts and the StyleSheets of the components. Sample data is invented."""
import html

T = dict(primary="#3A4F8F", accent="#F26B5B", muted="#8C93A8", legacy_blue="#0033A0", text="#111827",
         row="#1B2238", divider="#E6E9F2", tab_inactive="#98A2C0", error="#B00020", cal_bg="#EAF0FB",
         cal_border="#B8C4E6", empty_cell="#F5F7FC", today="#FFF6CC", card="#C9CED6")

css = f"""
*{{box-sizing:border-box;margin:0;padding:0}}
body{{background:#d9dce3;font-family:Inter,'Helvetica Neue',Arial,sans-serif;display:flex;flex-wrap:wrap;gap:24px;padding:24px;width:max-content}}
.phone{{width:390px;height:844px;background:#fff;position:relative;overflow:hidden;display:flex;flex-direction:column;color:{T['text']}}}
.sb{{position:absolute;top:0;left:0;right:0;height:47px;display:flex;justify-content:space-between;align-items:flex-end;padding:0 28px 8px;font-weight:600;font-size:15px;z-index:5;color:#000}}
.sb i{{display:inline-block;width:17px;height:10px;background:#000;border-radius:2px;margin-left:4px}}
.safe{{height:47px;flex:none}}
.col{{display:flex;flex-direction:column}} .row{{display:flex;flex-direction:row}}
.title{{font-size:24px;font-weight:600;line-height:29px}}
.btn{{background:{T['primary']};color:#fff;border-radius:8px;min-height:48px;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:600;padding:0 16px}}
.input{{border:1px solid {T['legacy_blue']};border-radius:8px;padding:12px;font-size:16px;min-height:48px;display:flex;align-items:center;color:#6b7280}}
.tabbar{{position:absolute;left:0;right:0;bottom:0;height:83px;background:#fff;border-top:1px solid {T['divider']};display:flex;padding-top:6px}}
.tab{{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:10px;color:{T['tab_inactive']}}}
.tab.on{{color:{T['primary']};font-weight:600}}
.tab svg{{width:26px;height:26px;fill:currentColor}}
.team{{padding:4px 2px;border-bottom:1px solid {T['divider']};background:#fff}}
.team .h{{min-height:44px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}}
.team .l{{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;font-size:16px;color:{T['row']}}}
.team .l b{{font-weight:700}} .team .l .s{{margin:0 8px;font-size:12px;font-family:'Noto Color Emoji'}}
.team.off .l{{color:{T['muted']};font-style:italic}}
.sw{{width:51px;height:31px;border-radius:16px;background:#e5e5ea;position:relative}} .sw::after{{content:'';position:absolute;top:2px;left:2px;width:27px;height:27px;border-radius:50%;background:#fff;box-shadow:0 2px 4px #0003}}
.sw.on{{background:#34c759}} .sw.on::after{{left:22px}}
.lab{{font-size:16px;font-weight:600;margin-top:8px}}
.pin{{border:1px solid {T['divider']};border-radius:8px;padding:12px;min-height:48px;display:flex;align-items:center;font-size:16px}}
.ch{{flex:1;min-height:48px;border:1px solid {T['primary']};border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:16px;color:{T['primary']};font-weight:500}}
.ch.on{{background:{T['primary']};color:#fff;border-width:2px;font-weight:700}}
.cal{{background:#fff;border-radius:12px;overflow:hidden;border:1px solid {T['cal_border']}}}
.wk{{display:flex}} .wk>div{{flex:1 1 0;min-width:0;overflow:hidden}}
.wh{{background:{T['legacy_blue']};color:#fff;font-size:12px;font-weight:600;text-align:center;padding:8px 0}}
.dc{{height:88px;border-right:.5px solid {T['cal_border']};border-bottom:.5px solid {T['cal_border']};padding:2px;display:flex;align-items:center;justify-content:center;position:relative}}
.dc .n{{position:absolute;top:2px;left:3px;font-size:12px}} .dc.today{{background:{T['today']}}} .dc.today .n{{font-weight:800;text-decoration:underline}}
.dc.e{{background:{T['empty_cell']}}} .dc.sel{{box-shadow:inset 0 0 0 3px {T['legacy_blue']}}}
.pb{{border-radius:4px;min-width:24px;min-height:24px;padding:0 2px;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center}}
.tabs2{{display:flex;gap:8px}} .t2{{flex:1;min-height:48px;border-radius:8px;border:1px solid {T['primary']};background:#fff;color:{T['primary']};display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:600}}
.t2.on{{background:{T['primary']};color:#fff;font-weight:800}}
.offer{{border:1px solid {T['card']};border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:4px;font-size:16px}}
.offer .t{{font-size:18px;font-weight:600}} .offer .pl{{display:flex;flex-wrap:wrap;gap:8px;align-items:center}}
.mark{{font-size:14px;font-weight:600;color:#8A1C00;background:#FDE7E1;border-radius:4px;padding:2px 6px}}
.cap{{position:absolute;left:0;right:0;bottom:-0px}}
"""

ICONS = {
 "people": '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.6"/><path d="M2 20c0-3.6 3-6 7-6s7 2.4 7 6z"/><circle cx="17.5" cy="9" r="2.8"/><path d="M17 14c3 0 5.5 1.8 5.5 4.8V20H18c0-2.5-.8-4.4-2-5.6.4-.3.9-.4 1-.4z"/></svg>',
 "calendar": '<svg viewBox="0 0 24 24"><path d="M7 2h2v2h6V2h2v2h3a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3zM5 9v10h14V9z"/></svg>',
 "swap": '<svg viewBox="0 0 24 24"><path d="M7 4l-5 5h4v6h2V9h4zM17 20l5-5h-4V9h-2v6h-4z"/></svg>',
 "person": '<svg viewBox="0 0 24 24"><circle cx="12" cy="7.5" r="4.5"/><path d="M3.5 21c0-4.6 3.6-7.5 8.5-7.5s8.5 2.9 8.5 7.5z"/></svg>',
}
def tabbar(active):
    items = [("people","My Teams"),("calendar","Play calendar"),("swap","My replacements"),("person","My profile")]
    return '<div class="tabbar">' + "".join(
        f'<div class="tab {"on" if k==active else ""}">{ICONS[i]}<span>{l}</span></div>' for k,(i,l) in enumerate(items)) + '</div>'
def status(): return '<div class="sb"><span>9:41</span><span><i></i><i></i><i style="width:25px"></i></span></div>'
def phone(name, body, tab=None):
    return f'<section><div style="font:600 14px Inter;margin-bottom:6px">{html.escape(name)}</div><div class="phone" id="{name}">{status()}<div class="safe"></div>{body}{tabbar(tab) if tab is not None else ""}</section>'.replace('</section>','</div></section>')

sp = '<span class="s">🏐</span>'
def team(season, pc, wd, tm, pl, owner=False, off=False):
    b = (lambda s: f"<b>{s}</b>") if owner else (lambda s: s)
    return f'<div class="team {"off" if off else ""}"><div class="h"><div class="l">{b(season)}{sp}{b(pc)}</div><div class="l">{b(wd)}{sp}{b(tm)}{sp}{b(pl)}</div></div></div>'

login = f'''<div class="col" style="padding:20px;gap:8px">
<div class="title" style="margin-bottom:8px">Log in</div>
<div class="input">E-mail</div>
<div class="row" style="gap:8px;align-items:center"><div class="input" style="flex:1">Password</div><div style="min-width:64px;min-height:48px;display:flex;align-items:center;justify-content:center;color:{T['primary']};font-weight:600;font-size:16px">Show</div></div>
<div class="btn" style="margin-top:8px">Log in</div>
<div class="row" style="gap:8px;align-items:center;padding:8px 0;font-size:16px">No account yet? <span style="color:{T['legacy_blue']};font-weight:600">Register</span></div></div>
<div style="position:absolute;left:0;right:0;bottom:34px;height:0"></div>'''
login = login.replace('class="phone"','class="phone"')

myteams = f'''<div class="col" style="padding:20px;gap:12px">
<div class="title" style="text-align:center;color:{T['row']}">My Teams</div>
<div class="row" style="gap:12px"><div class="btn" style="flex:1;border-radius:24px">Add Team</div><div class="btn" style="flex:1;border-radius:24px">Manage Teams</div></div>
<div class="row" style="align-items:center;justify-content:space-between;min-height:48px;font-size:16px"><span>Show inactive teams</span><div class="sw on"></div></div>
<div class="col">
{team("S/26","Drazdiak/2","Mon","18:00 - 20:00","8 players",owner=True)}
{team("S/26","Kuchajda/1","Wed","19:00 - 21:00","6 players")}
{team("S/26","Zlate piesky/3","Sat","10:00 - 12:00","8 players",owner=True)}
{team("W/25","Drazdiak/2","Mon","18:00 - 20:00","7 players",off=True)}
</div></div>'''

def cal():
    plays = {1:("DR",0),3:("ZL",1),6:("KU",2),8:("DR",0),10:("ZL",1),13:("KU",2),15:("DR",0),17:("ZL",1),22:("DR",0),24:("ZL",1),29:("DR",0)}
    pal = ["#0033A0","#1B7F3B","#7B3FA0"]
    wd = "".join(f'<div class="wh">{d}</div>' for d in ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"])
    rows = [f'<div class="wk">{wd}</div>']
    day = 1
    for w in range(5):
        cells = []
        for d in range(7):
            if day > 30: cells.append('<div class="dc e"></div>'); continue
            cls = "dc" + (" today" if day==17 else "") + (" sel" if day==22 else "")
            p = plays.get(day)
            blk = f'<div class="pb" style="background:{pal[p[1]]}">{p[0]}</div>' if p else ""
            cells.append(f'<div class="{cls}"><span class="n">{day}</span>{blk}</div>'); day += 1
        rows.append(f'<div class="wk">{"".join(cells)}</div>')
    return "".join(rows)

calendar = f'''<div style="flex:1;background:{T['cal_bg']};padding:72px 8px 24px;display:flex;flex-direction:column;gap:12px;overflow:hidden">
<div class="title">Play calendar</div>
<div class="tabs2"><div class="t2 on">Month</div><div class="t2">Day</div></div>
<div class="row" style="align-items:center;justify-content:space-between;gap:8px"><div class="btn" style="min-width:48px;padding:0;font-size:20px">‹</div><div style="font-size:20px;font-weight:600">June 2026</div><div class="btn" style="min-width:48px;padding:0;font-size:20px">›</div></div>
<div class="cal">{cal()}</div></div>'''

def offer(taken, mine):
    pl = '<div class="pl"><span>Jana K.</span><span style="font-size:14px">Owner</span></div><div class="pl"><span>Peter H.</span><span class="mark">Needs replacement</span></div><div class="pl"><span>Marek S.</span></div>'
    foot = (f'<div style="font-weight:600">You have a place</div><div class="btn" style="background:{T["legacy_blue"]};margin-top:8px">Take back my application</div>' if mine
            else f'<div class="btn" style="background:{T["legacy_blue"]};margin-top:8px">Apply</div>')
    return f'''<div class="offer"><div class="t">Team S/26</div><div>Drazdiak/2</div><div>Mon 22.06.2026</div><div>18:00 - 20:00</div><div>Charge 4,00 €</div>
<div class="col" style="margin-top:8px;gap:6px">{pl}</div><div style="font-weight:600;margin-top:8px">{taken} of 3 places taken</div>{foot}</div>'''
repl = f'<div class="col" style="padding:20px;gap:12px"><div class="title">My replacements</div>{offer(2,False)}{offer(3,True)}</div>'

profile = f'''<div class="col" style="align-items:center;padding:20px 0"><div class="title" style="align-self:stretch;text-align:center">My profile</div>
<div class="col" style="align-self:stretch;padding:20px;gap:8px">
<div class="lab">Display name</div><div class="pin">peterh</div>
<div class="lab">Language</div><div class="row" style="gap:8px"><div class="ch on">English</div><div class="ch">Slovenčina</div></div>
<div class="lab">New password</div><div class="pin"></div><div class="lab">Repeat new password</div><div class="pin"></div>
<div class="btn" style="background:{T['muted']};opacity:.6;margin-top:8px;min-width:120px">Save</div></div>
<div class="btn" style="margin:4px 0;padding:0 24px">Log out</div></div>'''

doc = f'<!doctype html><meta charset=utf-8><style>{css}</style><body>' + \
  phone("login", login) + phone("my-teams", myteams, 0) + phone("play-calendar-month", calendar, 1) + \
  phone("my-replacements", repl, 2) + phone("my-profile", profile, 3) + '</body>'
open("/home/claude/out/beachteams-ui/source/screens.html","w").write(doc)
print("ok")
