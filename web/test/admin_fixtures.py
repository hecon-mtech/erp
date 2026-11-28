"""Business-valid inputs for the complete PC/Code Mode menu contract."""
DATE = '2026-11-14'

def fixture(code, values, ctx):
    draft = dict(state='초안', **{'from':DATE, 'until':DATE}, careCharge=1200, extraCharge=300, basis='검수 계약서 v1')
    if code == '7-1':
        return draft
    if code == '7-2':
        return dict(kind='입금', amount=1000, evidence='검수 입금-1')
    if code == '7-2-1':
        confirmed = ctx['record']('7-1', {**draft,'state':'확정','draftId':ctx['7-1']})
        receipt = ctx['record']('7-2',dict(kind='수납 대사',amount=1000,sourceId=ctx['7-2'],invoiceId=confirmed,evidence='검수 수납-1'))
        ctx['confirmed_invoice']=confirmed
        return dict(receiptId=receipt,eligible=700,basis='검수 증빙')
    if code == '7-3':
        return dict(invoiceId=ctx['confirmed_invoice'],action='미수 잔액 확인',nextReview='2026-11-30')
    if code == '7-10':
        values.update(mode='직접 입력',rate=10000,days=2)
    if code == '9-1-1':
        return dict(key='면회 회차 예약 정원',value='2',basis='검수 운영 규칙')
    if code == '10-2':
        values['recipient']='검수 보호자'
    if code == '10-2-1':
        notice=ctx['record'](code,{**values,'stage':'안내문 작성'})
        values.update(stage='전달 확인',noticeId=notice)
    if code == '10-3':
        values.update(reader='검수 보호자',deliveryId=ctx['10-2'])
    if code == '10-5':
        values['url']='https://example.test/facility'
    if code == '10-8':
        values.update(action='태그 등록',tag='DEMO-A-101',place='검수동 복도')
    if code == '10-7':
        values.pop('bookingId',None)
        values.update(status='승인 대기',slot='15:00',eventTime='09:30',visitors=2)
    return values
