import request from './request'

function unwrap(response) {
  if (!response || response.code !== 1) {
    throw new Error(response?.message || '一卡通请求失败')
  }
  return response.data
}

export async function getCardAccount() {
  return unwrap(await request.get('/card/account'))
}

export async function listCardTransactions() {
  return unwrap(await request.get('/card/transactions'))
}

export async function rechargeCard(amount) {
  return unwrap(await request.post('/card/recharge', { amount }))
}

export async function refundCard(amount) {
  return unwrap(await request.post('/card/refund', { amount }))
}

export async function reportCardLoss() {
  return unwrap(await request.post('/card/report-loss'))
}

export async function removeCardLoss() {
  return unwrap(await request.post('/card/remove-loss'))
}
