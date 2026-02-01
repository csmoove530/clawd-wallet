/**
 * Redeem command - Redeem a referral code for USDC
 */

import chalk from 'chalk';
import ora from 'ora';
import inquirer from 'inquirer';
import { WalletManager } from '../../wallet/manager.js';
import { ReferralManager } from '../../referral/manager.js';
import { Treasury } from '../../referral/treasury.js';
import { AuditLogger } from '../../security/audit.js';
import { formatSuccess, formatError, formatInfo, formatWarning } from '../utils/formatters.js';

export interface RedeemOptions {
  code?: string;
}

export async function redeemCommand(options: RedeemOptions = {}): Promise<void> {
  console.log(chalk.bold('\n🎁 Redeem Referral Code\n'));

  // Initialize managers
  const walletManager = new WalletManager();
  const referralManager = new ReferralManager();

  // Load user wallet
  let userAddress: string;
  try {
    const wallet = await walletManager.loadFromKeychain();
    userAddress = wallet.address;
    console.log(formatInfo(`Wallet: ${chalk.cyan(userAddress)}\n`));
  } catch {
    console.log(formatError('No wallet found. Initialize one first with: clawd init'));
    process.exit(1);
  }

  // Get referral code
  let code = options.code;
  if (!code) {
    const response = await inquirer.prompt([
      {
        type: 'input',
        name: 'code',
        message: 'Enter your referral code:',
        validate: (input: string) => input.trim().length > 0 || 'Please enter a code'
      }
    ]);
    code = response.code;
  }

  const normalizedCode = code!.toUpperCase().trim();
  console.log('');

  // Validate the code
  const spinner = ora('Validating code...').start();

  const validation = referralManager.validateCode(normalizedCode);
  if (!validation.valid) {
    spinner.fail('Invalid code');
    console.log(formatError(validation.error || 'Code validation failed'));
    process.exit(1);
  }

  const referralCode = validation.referralCode!;
  spinner.succeed(`Valid code: ${chalk.green('$' + referralCode.amount + ' USDC')}`);

  // Check if this address has already redeemed
  if (referralManager.hasAddressRedeemed(userAddress)) {
    console.log(formatWarning('\n⚠️  This wallet has already redeemed a referral code.'));
    const { proceed } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'proceed',
        message: 'Continue anyway?',
        default: false
      }
    ]);
    if (!proceed) {
      console.log(formatInfo('Redemption cancelled.'));
      return;
    }
  }

  // Initialize treasury
  const treasury = new Treasury();
  const treasuryLoaded = await treasury.loadFromEnvOrKeychain();

  if (!treasuryLoaded) {
    spinner.fail('Treasury not configured');
    console.log(formatError('Treasury wallet not configured. Contact support.'));
    process.exit(1);
  }

  // Check treasury balance
  const balanceSpinner = ora('Checking treasury balance...').start();
  const hasFunds = await treasury.hasSufficientBalance(referralCode.amount);
  if (!hasFunds) {
    balanceSpinner.fail('Insufficient treasury funds');
    console.log(formatError('Treasury has insufficient balance. Please try again later.'));
    process.exit(1);
  }
  balanceSpinner.succeed('Treasury has sufficient balance');

  // Confirm redemption
  console.log('\n' + chalk.bold('📋 Redemption Details:'));
  console.log(`   Code:      ${chalk.cyan(normalizedCode)}`);
  console.log(`   Amount:    ${chalk.green('$' + referralCode.amount + ' USDC')}`);
  console.log(`   Recipient: ${chalk.cyan(userAddress)}`);
  console.log(`   Network:   ${chalk.gray('Base Mainnet')}`);

  if (referralCode.campaign) {
    console.log(`   Campaign:  ${chalk.gray(referralCode.campaign)}`);
  }

  console.log('');
  const { confirm } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'confirm',
      message: 'Proceed with redemption?',
      default: true
    }
  ]);

  if (!confirm) {
    console.log(formatInfo('\nRedemption cancelled.'));
    return;
  }

  // Execute transfer
  const transferSpinner = ora('Sending USDC...').start();

  const result = await treasury.transfer(userAddress, referralCode.amount);

  if (!result.success) {
    transferSpinner.fail('Transfer failed');
    console.log(formatError(result.error || 'Unknown error'));

    // Log failure
    await AuditLogger.logAction('referral_redemption_failed', {
      code: normalizedCode,
      address: userAddress,
      amount: referralCode.amount,
      error: result.error
    });

    process.exit(1);
  }

  // Mark code as redeemed
  referralManager.markRedeemed(normalizedCode, userAddress, result.txHash!);

  transferSpinner.succeed('Transfer complete!');

  // Log success
  await AuditLogger.logAction('referral_redeemed', {
    code: normalizedCode,
    address: userAddress,
    amount: referralCode.amount,
    txHash: result.txHash
  });

  // Display success
  console.log('\n' + chalk.green.bold('✓ Redemption Successful!\n'));
  console.log(`   Amount:      ${chalk.green('$' + referralCode.amount + ' USDC')}`);
  console.log(`   Transaction: ${chalk.cyan(result.txHash)}`);
  console.log(`   Block:       ${chalk.gray('#' + result.blockNumber)}`);
  console.log(`\n   View on Basescan:`);
  console.log(`   ${chalk.blue(Treasury.getExplorerUrl(result.txHash!))}`);

  console.log('\n' + formatSuccess('🎉 Your wallet has been funded! Run `clawd balance` to check.\n'));
}
