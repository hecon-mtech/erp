def fixture(code, values, ctx):
    if code == '2-3':
        values.update(status='실시', actualTime='11:00')
    if code == '1-6':
        values.update(kind='연계 문서', delivery='제공 완료', evidence='제공 증빙 1')
    if code == '3-1':
        values.update(kind='투약', value='1', unit='정')
    if code == '2-1':
        values.update(service='체위변경', outcome='제공', count=2, observation='직접 확인')
    if code == '3-2':
        values.update(activity='체위변경')
    return values
