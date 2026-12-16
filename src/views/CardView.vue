<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { Lock, Plus, RefreshLeft, Unlock } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus/es/components/message/index'
import { ElMessageBox } from 'element-plus/es/components/message-box/index'
import PageContainer from '../components/PageContainer.vue'
import {
  getCardAccount,
  listCardTransactions,
  rechargeCard,
  refundCard,
  removeCardLoss,
  reportCardLoss
} from '../api/card'

const account = ref(null)
const transactions = ref([])
const loading = ref(false)
const actionLoading = ref(false)
const range = ref([])

const amountDialog = reactive({
  visible: false,
  type: 'recharge',
  amount: 100
})

const dialogTitle = computed(() => amountDialog.type === 'refund' ? '余额退款' : '账户充值')
const quickAmounts = computed(() => (
  amountDialog.type === 'refund' ? [20, 50, 100, 200] : [50, 100, 200, 500]
))
const maxAmount = computed(() => (
  amountDialog.type === 'refund'
    ? Math.max(0.01, Number(account.value?.balance || 0))
    : 10000
))
const projectedBalance = computed(() => {
  if (!account.value) return 0
  const amount = Number(amountDialog.amount || 0)
  return amountDialog.type === 'refund'
    ? Math.max(0, Number(account.value.balance) - amount)
    : Number(account.value.balance) + amount
})
const filtered = computed(() => {
  const rows = transactions.value.map((item) => ({
    ...item,
    displayTime: formatDateTime(item.time)
  }))
  if (!range.value || range.value.length !== 2) return rows
  return rows.filter((item) => {
    const day = item.displayTime.slice(0, 10)
    return day >= range.value[0] && day <= range.value[1]
  })
})

onMounted(loadCard)

async function loadCard() {
  loading.value = true
  try {
    const [accountData, transactionData] = await Promise.all([
      getCardAccount(),
      listCardTransactions()
    ])
    account.value = accountData
    transactions.value = transactionData
  } finally {
    loading.value = false
  }
}

function openAmountDialog(type) {
  if (account.value?.status !== 1) {
    ElMessage.warning('请先解除挂失后再操作')
    return
  }
  amountDialog.type = type
  amountDialog.amount = type === 'refund'
    ? Math.min(50, Number(account.value.balance))
    : 100
  amountDialog.visible = true
}

async function submitAmount() {
  const amount = Number(amountDialog.amount)
  if (!Number.isFinite(amount) || amount < 0.01) {
    ElMessage.warning('请输入大于 0 的金额')
    return
  }
  if (amountDialog.type === 'refund' && amount > Number(account.value.balance)) {
    ElMessage.warning('退款金额不能超过当前余额')
    return
  }

  actionLoading.value = true
  try {
    if (amountDialog.type === 'refund') {
      await refundCard(amount)
      ElMessage.success('退款成功，交易记录已更新')
    } else {
      await rechargeCard(amount)
      ElMessage.success('充值成功，交易记录已更新')
    }
    amountDialog.visible = false
    await loadCard()
  } finally {
    actionLoading.value = false
  }
}

async function handleLoss() {
  try {
    await ElMessageBox.confirm(
      '挂失后卡片将立即停用，充值、退款和消费均不可用。确定挂失吗？',
      '挂失确认',
      { type: 'warning', confirmButtonText: '确认挂失' }
    )
  } catch {
    return
  }
  actionLoading.value = true
  try {
    account.value = await reportCardLoss()
    ElMessage.success('一卡通已挂失')
  } finally {
    actionLoading.value = false
  }
}

async function handleRemoveLoss() {
  try {
    await ElMessageBox.confirm('确认解除当前一卡通的挂失状态吗？', '解除挂失', {
      type: 'info',
      confirmButtonText: '确认解挂'
    })
  } catch {
    return
  }
  actionLoading.value = true
  try {
    account.value = await removeCardLoss()
    ElMessage.success('一卡通已恢复正常')
  } finally {
    actionLoading.value = false
  }
}

function formatDateTime(value) {
  return value ? String(value).replace('T', ' ').slice(0, 16) : '-'
}
</script>

<template>
  <PageContainer>
    <div v-loading="loading" class="card-page">
      <div class="page-head">
        <div>
          <h2 class="page-title">一卡通</h2>
          <p class="page-desc">
            账户余额和交易流水实时更新，所有操作均在当前页面完成。
          </p>
        </div>
      </div>

      <template v-if="account">
        <div class="overview">
          <div class="panel balance-card">
            <div class="stat-label">账户余额</div>
            <div class="balance-value">¥ {{ Number(account.balance).toFixed(2) }}</div>
            <div class="muted">{{ account.cardNo }}</div>
            <div class="balance-actions">
              <el-button
                type="primary"
                :icon="Plus"
                :disabled="account.status !== 1 || actionLoading"
                @click="openAmountDialog('recharge')"
              >
                充值
              </el-button>
              <el-button
                :icon="RefreshLeft"
                :disabled="account.status !== 1 || actionLoading || Number(account.balance) <= 0"
                @click="openAmountDialog('refund')"
              >
                退款
              </el-button>
              <el-button
                v-if="account.status === 1"
                :icon="Lock"
                :loading="actionLoading"
                @click="handleLoss"
              >
                挂失
              </el-button>
              <el-button
                v-else-if="account.status === 2"
                :icon="Unlock"
                :loading="actionLoading"
                @click="handleRemoveLoss"
              >
                解挂
              </el-button>
            </div>
          </div>

          <div class="panel status-panel">
            <div class="stat-label">卡片状态</div>
            <div class="stat-value">
              <el-tag :type="account.status === 1 ? 'success' : 'danger'" effect="plain">
                {{ account.statusName }}
              </el-tag>
            </div>
            <p class="muted status-tip">
              {{ account.status === 1
                ? '卡片可正常使用。充值和退款提交后，余额与交易流水会同步更新。'
                : '卡片当前不可用于交易，可点击“解挂”恢复。' }}
            </p>
            <div class="sync-time">最近同步 {{ formatDateTime(account.updatedAt) }}</div>
          </div>
        </div>

        <div class="panel">
          <div class="table-title-row">
            <div>
              <h3 class="panel-title">交易明细</h3>
              <p class="table-desc">包含消费、充值和退款记录</p>
            </div>
            <span class="muted">共 {{ filtered.length }} 条记录</span>
          </div>
          <div class="toolbar">
            <el-date-picker
              v-model="range"
              type="daterange"
              value-format="YYYY-MM-DD"
              start-placeholder="开始日期"
              end-placeholder="结束日期"
            />
          </div>

          <el-table :data="filtered" border empty-text="暂无交易记录">
            <el-table-column prop="displayTime" label="交易时间" width="180" />
            <el-table-column prop="merchant" label="商户 / 地点" />
            <el-table-column prop="type" label="类型" width="100">
              <template #default="{ row }">
                <el-tag
                  size="small"
                  effect="plain"
                  :type="row.typeCode === 2 ? 'success' : row.typeCode === 3 ? 'warning' : 'info'"
                >
                  {{ row.type }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="金额" width="130" align="right">
              <template #default="{ row }">
                <span :class="Number(row.amount) > 0 ? 'amount-in' : 'amount-out'">
                  {{ Number(row.amount) > 0 ? '+' : '' }}{{ Number(row.amount).toFixed(2) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="交易后余额" width="130" align="right">
              <template #default="{ row }">
                ¥ {{ Number(row.balanceAfter).toFixed(2) }}
              </template>
            </el-table-column>
          </el-table>
        </div>
      </template>
    </div>

    <el-dialog
      v-model="amountDialog.visible"
      :title="dialogTitle"
      width="460px"
      :close-on-click-modal="false"
    >
      <div class="amount-dialog">
        <div class="amount-summary">
          <span>{{ amountDialog.type === 'refund' ? '可退款余额' : '当前余额' }}</span>
          <strong>¥ {{ Number(account?.balance || 0).toFixed(2) }}</strong>
        </div>

        <label class="field-label">
          {{ amountDialog.type === 'refund' ? '退款金额' : '充值金额' }}
        </label>
        <el-input-number
          v-model="amountDialog.amount"
          :min="0.01"
          :max="maxAmount"
          :step="10"
          :precision="2"
          controls-position="right"
          class="amount-input"
        />

        <div class="quick-amounts">
          <button
            v-for="value in quickAmounts"
            :key="value"
            type="button"
            class="quick-amount"
            :class="{ active: Number(amountDialog.amount) === value }"
            :disabled="value > maxAmount"
            @click="amountDialog.amount = value"
          >
            ¥{{ value }}
          </button>
        </div>

        <div class="amount-preview">
          <span>操作后预计余额</span>
          <strong>¥ {{ projectedBalance.toFixed(2) }}</strong>
        </div>
        <p class="dialog-tip">
          {{ amountDialog.type === 'refund'
            ? '退款从当前一卡通余额扣除，并生成一条退款流水。'
            : '充值成功后立即计入当前一卡通余额，并生成一条充值流水。' }}
        </p>
      </div>
      <template #footer>
        <el-button @click="amountDialog.visible = false">取消</el-button>
        <el-button type="primary" :loading="actionLoading" @click="submitAmount">
          确认{{ amountDialog.type === 'refund' ? '退款' : '充值' }}
        </el-button>
      </template>
    </el-dialog>
  </PageContainer>
</template>

<style scoped>
.overview {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 16px;
  margin-bottom: 16px;
}

.overview .panel + .panel {
  margin-top: 0;
}

.balance-value {
  margin: 8px 0 6px;
  font-size: 30px;
  font-weight: 500;
  line-height: 1.2;
}

.balance-actions {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}

.status-tip {
  margin: 12px 0 0;
  line-height: 1.6;
}

.amount-in {
  color: #67c23a;
}

.amount-out {
  color: #303133;
}
</style>

<style scoped>
.overview {
  grid-template-columns: minmax(320px, 0.9fr) minmax(300px, 1.1fr);
  gap: 20px;
  margin-bottom: 20px;
}

.balance-card {
  position: relative;
  overflow: hidden;
  border-color: var(--sp-ink);
  background: var(--sp-ink);
}

.balance-card::after {
  position: absolute;
  right: -56px;
  bottom: -84px;
  width: 200px;
  height: 200px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 50%;
  content: "";
}

.balance-card .stat-label {
  color: #a8c7bb;
}

.balance-value {
  margin: 10px 0 8px;
  color: #fff;
  font-size: 38px;
  font-weight: 680;
  letter-spacing: -0.02em;
}

.balance-card .muted {
  color: rgba(255, 255, 255, 0.5);
}

.balance-actions {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 24px;
}

.balance-actions :deep(.el-button) {
  margin-left: 0;
}

.balance-actions :deep(.el-button--primary) {
  border-color: #fff;
  background: #fff;
  color: var(--sp-ink);
}

.balance-actions :deep(.el-button--default) {
  border-color: rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}

.balance-actions :deep(.el-button.is-disabled) {
  border-color: rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.35);
}

.overview > .panel:not(.balance-card) {
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.overview .stat-value {
  margin: 12px 0 2px;
}

.status-tip {
  max-width: 520px;
  font-size: 12px;
  line-height: 1.7;
}

.sync-time {
  margin-top: 18px;
  color: var(--sp-muted);
  font-size: 12px;
}

.table-title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.table-desc {
  margin: 6px 0 0;
  color: var(--sp-muted);
  font-size: 12px;
}

.amount-in {
  color: var(--sp-primary);
  font-weight: 650;
}

.amount-out {
  color: var(--sp-text);
}

.amount-dialog {
  display: flex;
  flex-direction: column;
}

.amount-summary,
.amount-preview {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-radius: var(--sp-radius-control);
  background: var(--sp-surface-subtle);
}

.amount-summary {
  margin-bottom: 20px;
  color: var(--sp-muted);
  font-size: 12px;
}

.amount-summary strong {
  color: var(--sp-ink);
  font-size: 18px;
}

.field-label {
  margin-bottom: 8px;
  color: var(--sp-text);
  font-size: 13px;
  font-weight: 600;
}

.amount-input {
  width: 100%;
}

.quick-amounts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin: 14px 0;
}

.quick-amount {
  height: 36px;
  border: 1px solid var(--sp-border);
  border-radius: var(--sp-radius-control);
  background: var(--sp-surface);
  color: var(--sp-text);
  cursor: pointer;
}

.quick-amount:hover,
.quick-amount.active {
  border-color: var(--sp-primary);
  background: var(--sp-primary-soft);
  color: var(--sp-primary);
}

.quick-amount:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.amount-preview {
  margin-top: 4px;
  color: var(--sp-muted);
  font-size: 12px;
}

.amount-preview strong {
  color: var(--sp-primary);
  font-size: 16px;
}

.dialog-tip {
  margin: 12px 0 0;
  color: var(--sp-muted);
  font-size: 12px;
  line-height: 1.6;
}

@media (max-width: 1180px) {
  .overview {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .table-title-row {
    flex-direction: column;
  }

  .quick-amounts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
