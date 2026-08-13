import { expect, test } from '@playwright/test'

test('полный рейс, блокировка и сохранение', async ({ page }) => {
  const errors: string[] = []
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  await page.goto('/')
  await expect(page.getByText('Карта маршрутов')).toBeVisible()
  await expect(page.getByRole('button', { name: /ЗАПУСТИТЬ ДОСТАВКУ/ })).toBeEnabled()
  await page.getByRole('button', { name: /ЗАПУСТИТЬ ДОСТАВКУ/ }).click()
  await expect(page.getByText('ДОСТАВКА В ПУТИ')).toBeVisible()
  await page.getByRole('button', { name: '+1 час' }).click()
  await page.getByRole('button', { name: '+1 час' }).click()
  await page.getByRole('button', { name: '+1 час' }).click()
  await page.getByRole('button', { name: '+1 час' }).click()
  await page.getByRole('button', { name: 'Заказы 9' }).click()
  await expect(page.getByText('доставлен').first()).toBeVisible()
  await page.getByText('Буровые штанги').click()
  await expect(page.getByText('Запуск заблокирован')).toBeVisible()
  await expect(page.getByText(/Груз тяжелее допустимого/)).toBeVisible()
  await page.waitForTimeout(600)
  await page.reload()
  await expect(page.getByText('доставлен').first()).toBeVisible()
  expect(errors).toEqual([])
})
