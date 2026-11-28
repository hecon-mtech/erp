def fixture(code, values, ctx):
    if code in ('4-1','4-2','5-1','5-2','5-5-1','8-1-1','8-8'):
        values.update(startTime='10:00', endTime='11:00')
    if code in ('4-1','4-2','5-1','5-2'):
        values.pop('scheduleId',None)
    if code=='4-1':
        values['therapist']='reader'
    if code=='5-1':
        values['facilitator']='reader'
    if code=='6-4':
        values.pop('previousId',None)
    if code=='8-2':
        values.update(startTime='20:00',endTime='07:00',endDate='2026-11-15')
    if code=='8-13':
        values.pop('requestEntry',None)
    return values
