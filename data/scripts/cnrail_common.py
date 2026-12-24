"""cnrail 2.0 数据导入的共享定义与纯函数。

数据来源：https://cnrail.geogv.org/zhcn/ （中国铁路地图，内容按 CC BY-SA 4.0 提供）。
本模块只包含站点/线路分类、名称归一化、行政区解析等生成脚本共用的工具，
不参与浏览器运行。
"""
from __future__ import annotations

import re
from functools import lru_cache

SITE_URL = 'https://cnrail.geogv.org/zhcn/'
SITE_DATA_VERSION = 'wtrans2-20261125'

# 与 src/data/cnrailLines.ts 中的 CNRAIL_LINE_CLASSES 保持一致。
LINE_CLASSES = {
    'hsr': {'name': '高速铁路', 'color': '#ff3300'},
    'fast': {'name': '快速铁路', 'color': '#ff9900'},
    'intercity': {'name': '城际铁路', 'color': '#ffcc00'},
    'passenger': {'name': '普通铁路（客运）', 'color': '#33a02c'},
    'freight': {'name': '普通铁路（货运）', 'color': '#86b300'},
    'other': {'name': '其他（专用线、联络线）', 'color': '#6464b5'},
}

STATION_CATEGORIES = {
    'station0': {'label': '重要枢纽（客/货）', 'kind': 'station'},
    'station1': {'label': '主要车站（客/货）', 'kind': 'station'},
    'station2': {'label': '中等车站（客/货）', 'kind': 'station'},
    'station4': {'label': '小型车站（客/货）', 'kind': 'station'},
    'station5': {'label': '小型车站（无旅客服务）', 'kind': 'station'},
    'stationf1': {'label': '重要货运车站', 'kind': 'station'},
    'stationf2': {'label': '次要货运车站', 'kind': 'station'},
    'stationf5': {'label': '小型车站', 'kind': 'station'},
    'marshaling_yard1': {'label': '大型编组站', 'kind': 'station'},
    'marshaling_yard2': {'label': '中小编组站', 'kind': 'station'},
    'signal_station': {'label': '线路所/信号站', 'kind': 'station'},
    'facility': {'label': '其他铁路设施', 'kind': 'facility'},
    'depot': {'label': '铁路货场', 'kind': 'facility'},
    'coach_yard': {'label': '动车整备场', 'kind': 'facility'},
    'unknown': {'label': '未分类', 'kind': 'station'},
}

TYPE_TO_CATEGORY = {
    'S0': 'station0',
    'S1': 'station1',
    'S2': 'station2',
    'S4': 'station4',
    'S5': 'station5',
    'F1': 'stationf1',
    'F2': 'stationf2',
    'F5': 'stationf5',
    'M1': 'marshaling_yard1',
    'M2': 'marshaling_yard2',
    'X': 'signal_station',
}

ICON_TO_CATEGORY = {
    'station0': 'station0',
    'station1': 'station1',
    'station2': 'station2',
    'station4': 'station4',
    'station5': 'station5',
    'stationf1': 'stationf1',
    'stationf2': 'stationf2',
    'stationf5': 'stationf5',
    'marshaling_yard1': 'marshaling_yard1',
    'marshaling_yard2': 'marshaling_yard2',
    'signal_station': 'signal_station',
    'railway_facility': 'facility',
    'railway_depot': 'depot',
    'railway_coach_yard': 'coach_yard',
}

MUNICIPALITIES = {'北京市', '天津市', '上海市', '重庆市'}
SARS = {'香港特别行政区', '澳门特别行政区'}

LINE_SUFFIX_RE = re.compile(r'(东|西|南|北|内|外)段$')


def category_from_tile(type_code, icon=None):
    """把 cnrail 矢量瓦片 railpoi 的 type/icon 转成统一的站点类别 ID。"""
    if icon in ICON_TO_CATEGORY:
        return ICON_TO_CATEGORY[icon]
    if type_code in TYPE_TO_CATEGORY:
        return TYPE_TO_CATEGORY[type_code]
    # 部分设施图层的 type 直接用了 icon 名称。
    if type_code in ICON_TO_CATEGORY:
        return ICON_TO_CATEGORY[type_code]
    return None


def normalize_name(name, strip_section=False):
    """把 OSM/cnrail 的线路名归一到可比较的键。

    例：京沪高铁、京沪高速线、京沪高速铁路 -> 京沪高速；
    胶济客运专线、胶济客专线 -> 胶济客专；
    京沪铁路、京沪线 -> 京沪。
    """
    s = re.sub(r'\s+', '', name or '')
    s = s.replace('高速铁路', '高速').replace('高铁', '高速')
    s = s.replace('客运专线', '客专').replace('客专线', '客专')
    s = s.replace('城际铁路', '城际').replace('城际线', '城际')
    if s.endswith('铁路'):
        s = s[:-2]
    if strip_section:
        s = LINE_SUFFIX_RE.sub('', s)
    if s.endswith('线'):
        s = s[:-1]
    return s


@lru_cache(maxsize=200000)
def name_keys(name):
    """返回线路名的多个归一化别名，兼容 OSM 与 cnrail 的命名差异。"""
    keys = set()
    for strip_section in (False, True):
        canonical = normalize_name(name, strip_section)
        keys.add(canonical)
        if '高速' in canonical:
            keys.add(canonical.replace('高速', '客专'))
        if '客专' in canonical:
            keys.add(canonical.replace('客专', '高速'))
    return {key for key in keys if key}


def class_from_type(type_code):
    t = type_code or ''
    if t.startswith('HSR'):
        return 'hsr'
    if t.startswith('RR'):
        return 'fast'
    if t.startswith('R'):
        return 'passenger'
    if t.startswith('F'):
        return 'freight'
    return 'other'


def class_from_railtype(railtype, line_name=''):
    if railtype == 'LINK' or railtype == '铁路渡轮':
        return 'other'
    if '城际' in (line_name or ''):
        return 'intercity'
    if railtype == '高速铁路':
        return 'hsr'
    if railtype == '快速铁路':
        return 'fast'
    if railtype == '普速铁路':
        return 'passenger'
    if railtype and '高速' in railtype:
        return 'hsr'
    return 'other'


def parse_track_count(raw):
    """从 cnrail 线路的 lines 字段或瓦片类型后缀提取 1/2；混合区段返回 None。"""
    if isinstance(raw, (int, float)):
        return int(raw) if raw in (1, 2) else None
    if isinstance(raw, str):
        text = raw.strip()
        if text in ('1', '2'):
            return int(text)
        # 形如“（浩勒报吉南至陶利庙南） 1\n（陶利庙南至坪田） 2”。
        values = {int(value) for value in re.findall(r'(?<!\d)([12])(?!\d)', text)}
        if len(values) == 1:
            return values.pop()
    return None


def tracks_from_type(type_code):
    t = type_code or ''
    if not t or t in ('NONE', 'MINOR'):
        return None
    if t.endswith('2'):
        return 2
    if t.startswith(('HSR', 'RR', 'R', 'F')):
        return 1
    return None


def clean_location(location):
    return re.sub(r'^中国\s*', '', (location or '').strip()).replace(' ', '')


def parse_location(location, provinces):
    """解析 cnrail 的 '省 市 区' / '中国 直辖市 区' 行政区字符串。"""
    tokens = [token for token in re.split(r'\s+', (location or '').strip()) if token]
    if tokens and tokens[0] == '中国':
        tokens = tokens[1:]
    province = ''
    index = -1
    for i, token in enumerate(tokens):
        if token in provinces:
            province = token
            index = i
            break
    if index < 0:
        province = tokens[0] if tokens else ''
        city = tokens[1] if len(tokens) > 1 else ''
        district = tokens[2] if len(tokens) > 2 else ''
        return province, city, district, tokens
    rest = tokens[index + 1:]
    if province in MUNICIPALITIES or province in SARS:
        city = province
        district = rest[0] if rest else ''
    else:
        city = rest[0] if rest else ''
        district = rest[1] if len(rest) > 1 else ''
    return province, city, district, tokens


def station_short_name(full_name, category):
    """正式站名保留“站”后缀；cnrail 站点类去掉末尾“站”作为 name，设施保持原名。"""
    full = (full_name or '').strip()
    if not full:
        return ''
    kind = STATION_CATEGORIES.get(category or 'unknown', STATION_CATEGORIES['unknown'])['kind']
    if kind == 'station' and full.endswith('站'):
        return full[:-1]
    return full
