/**
 * Referral command - Admin commands for managing referral codes
 */

import chalk from 'chalk';
import ora from 'ora';
import inquirer from 'inquirer';
import { ReferralManager } from '../../referral/manager.js';
import { Treasury } from '../../referral/treasury.js';
import { formatSuccess, formatError, formatInfo, formatWarning } from '../utils/formatters.js';

export interface ReferralOptions {
  amount?: string;
  count?: string;
  expiry?: string;
  campaign?: string;
  prefix?: string;
  limit?: string;
  json?: boolean;
  active?: boolean;
  redeemed?: boolean;
}

/**
 * Generate new referral codes
 */
export async function referralGenerateCommand(options: ReferralOptions = {}): Promise<void> {
  console.log(chalk.bold('\n🎟️  Generate Referral Codes\n'));

  const referralManager = new ReferralManager();
  const config = referralManager.getConfig();

  // Parse options or prompt
  let amount = options.amount ? parseFloat(options.amount) : config.defaultAmount;
  let count = options.count ? parseInt(options.count) : 1;
  let expiryDays = options.expiry ? parseInt(options.expiry) : config.defaultExpiry;
  const campaign = options.campaign || null;
  const prefix = options.prefix || config.codePrefix;

  // Interactive mode if no options provided
  if (!options.amount && !options.count) {
    const countResponse = await inquirer.prompt([{
      type: 'input',
      name: 'count',
      message: 'How many codes to generate?',
      default: '1',
      validate: (input: string) => {
        const n = parseInt(input);
        return (n > 0 && n <= 100) || 'Enter 1-100';
      }
    }]);

    const amountResponse = await inquirer.prompt([{
      type: 'input',
      name: 'amount',
      message: 'USDC amount per code?',
      default: config.defaultAmount.toString()
    }]);

    const expiryResponse = await inquirer.prompt([{
      type: 'input',
      name: 'expiry',
      message: 'Expiry in days (0 = never)?',
      default: config.defaultExpiry.toString()
    }]);

    count = parseInt(countResponse.count);
    amount = parseFloat(amountResponse.amount);
    expiryDays = parseInt(expiryResponse.expiry);
  }

  // Check treasury balance
  const treasury = new Treasury();
  const treasuryLoaded = await treasury.loadFromEnvOrKeychain();

  if (treasuryLoaded) {
    const { balance } = await treasury.getBalance();
    const requiredAmount = amount * count;
    console.log(formatInfo(`Treasury balance: $${balance} USDC`));

    if (parseFloat(balance) < requiredAmount) {
      console.log(formatWarning(`⚠️  Treasury may not cover all redemptions ($${requiredAmount} needed)`));
    }
  } else {
    console.log(formatWarning('⚠️  Treasury not configured - codes will be generated but payouts need treasury setup'));
  }

  // Generate codes
  const spinner = ora(`Generating ${count} code(s)...`).start();

  const codes = referralManager.createBatch(count, {
    amount,
    expiresInDays: expiryDays,
    campaign: campaign || undefined,
    prefix
  }, 'cli-admin');

  spinner.succeed(`Generated ${codes.length} code(s)`);

  // Display codes
  console.log('\n' + chalk.bold('Generated Codes:'));
  console.log(chalk.gray('─'.repeat(60)));

  if (options.json) {
    console.log(JSON.stringify(codes.map(c => ({
      code: c.code,
      amount: c.amount,
      expiresAt: c.expiresAt ? new Date(c.expiresAt).toISOString() : null
    })), null, 2));
  } else {
    for (const code of codes) {
      const expiry = code.expiresAt
        ? new Date(code.expiresAt).toLocaleDateString()
        : 'Never';
      console.log(`  ${chalk.cyan.bold(code.code)}  │  $${code.amount} USDC  │  Expires: ${expiry}`);
    }
  }

  console.log(chalk.gray('─'.repeat(60)));
  console.log(formatSuccess(`\n✓ ${codes.length} code(s) ready for distribution\n`));
}

/**
 * List existing referral codes
 */
export async function referralListCommand(options: ReferralOptions = {}): Promise<void> {
  console.log(chalk.bold('\n📋 Referral Codes\n'));

  const referralManager = new ReferralManager();

  const limit = options.limit ? parseInt(options.limit) : 20;

  const codes = referralManager.listCodes({
    active: options.active,
    redeemed: options.redeemed,
    campaign: options.campaign,
    limit
  });

  if (codes.length === 0) {
    console.log(formatInfo('No codes found matching criteria.\n'));
    return;
  }

  if (options.json) {
    console.log(JSON.stringify(codes, null, 2));
    return;
  }

  // Table header
  console.log(chalk.gray('─'.repeat(90)));
  console.log(
    chalk.bold('Code'.padEnd(12)) +
    chalk.bold('Amount'.padEnd(10)) +
    chalk.bold('Status'.padEnd(12)) +
    chalk.bold('Campaign'.padEnd(15)) +
    chalk.bold('Created'.padEnd(12)) +
    chalk.bold('Expires'.padEnd(12)) +
    chalk.bold('Redeemed By')
  );
  console.log(chalk.gray('─'.repeat(90)));

  const now = Date.now();

  for (const code of codes) {
    let status: string;
    if (code.redeemedAt) {
      status = chalk.green('Redeemed');
    } else if (code.expiresAt && code.expiresAt < now) {
      status = chalk.red('Expired');
    } else {
      status = chalk.yellow('Active');
    }

    const created = new Date(code.createdAt).toLocaleDateString();
    const expires = code.expiresAt
      ? new Date(code.expiresAt).toLocaleDateString()
      : chalk.gray('Never');
    const redeemedBy = code.redeemedBy
      ? code.redeemedBy.slice(0, 8) + '...'
      : chalk.gray('-');

    console.log(
      chalk.cyan(code.code.padEnd(12)) +
      ('$' + code.amount).padEnd(10) +
      status.padEnd(20) + // Extra padding for color codes
      (code.campaign || chalk.gray('-')).toString().padEnd(15) +
      created.padEnd(12) +
      expires.toString().padEnd(20) +
      redeemedBy
    );
  }

  console.log(chalk.gray('─'.repeat(90)));
  console.log(chalk.gray(`Showing ${codes.length} code(s)\n`));
}

/**
 * Show referral statistics
 */
export async function referralStatsCommand(): Promise<void> {
  console.log(chalk.bold('\n📊 Referral Statistics\n'));

  const referralManager = new ReferralManager();
  const stats = referralManager.getStats();

  console.log(chalk.gray('─'.repeat(40)));
  console.log(`  Total Codes:       ${chalk.cyan(stats.totalCodes)}`);
  console.log(`  Active:            ${chalk.yellow(stats.activeCodesCount)}`);
  console.log(`  Redeemed:          ${chalk.green(stats.redeemedCodesCount)}`);
  console.log(`  Expired:           ${chalk.red(stats.expiredCodesCount)}`);
  console.log(`  Total Paid Out:    ${chalk.green('$' + stats.totalPaidOut + ' USDC')}`);

  if (stats.averageRedemptionTime) {
    const avgDays = Math.round(stats.averageRedemptionTime / (24 * 60 * 60 * 1000));
    console.log(`  Avg Time to Redeem: ${avgDays} days`);
  }
  console.log(chalk.gray('─'.repeat(40)));

  // Show treasury balance
  const treasury = new Treasury();
  if (await treasury.loadFromEnvOrKeychain()) {
    const { balance } = await treasury.getBalance();
    console.log(`\n  Treasury Balance:  ${chalk.green('$' + balance + ' USDC')}`);
    console.log(`  Treasury Address:  ${chalk.gray(treasury.getAddress())}`);
  }

  console.log('');
}

/**
 * Setup treasury wallet
 */
export async function referralTreasuryCommand(): Promise<void> {
  console.log(chalk.bold('\n🏦 Treasury Setup\n'));

  const treasury = new Treasury();
  const isConfigured = await treasury.loadFromEnvOrKeychain();

  if (isConfigured) {
    const { balance } = await treasury.getBalance();
    console.log(formatInfo('Treasury is already configured:\n'));
    console.log(`  Address: ${chalk.cyan(treasury.getAddress())}`);
    console.log(`  Balance: ${chalk.green('$' + balance + ' USDC')}`);
    console.log(`\n  View on Basescan:`);
    console.log(`  ${chalk.blue(Treasury.getAddressExplorerUrl(treasury.getAddress()!))}`);

    const { action } = await inquirer.prompt([
      {
        type: 'list',
        name: 'action',
        message: 'What would you like to do?',
        choices: [
          { name: 'Keep current treasury', value: 'keep' },
          { name: 'Replace with new wallet', value: 'replace' },
          { name: 'Import existing wallet', value: 'import' }
        ]
      }
    ]);

    if (action === 'keep') {
      console.log(formatInfo('\nTreasury unchanged.\n'));
      return;
    }

    if (action === 'replace') {
      const { confirm } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'confirm',
          message: chalk.red('WARNING: This will replace your treasury wallet. Continue?'),
          default: false
        }
      ]);
      if (!confirm) return;
    }
  }

  // Setup options
  const { setupType } = await inquirer.prompt([
    {
      type: 'list',
      name: 'setupType',
      message: 'How would you like to set up the treasury?',
      choices: [
        { name: 'Generate new wallet', value: 'generate' },
        { name: 'Import existing private key', value: 'import' }
      ]
    }
  ]);

  let privateKey: string;
  let address: string;

  if (setupType === 'generate') {
    const wallet = Treasury.generateNewWallet();
    privateKey = wallet.privateKey;
    address = wallet.address;

    console.log('\n' + chalk.yellow.bold('⚠️  IMPORTANT: Save this private key securely!'));
    console.log(chalk.yellow('   It will not be shown again.\n'));
    console.log(`   Address:     ${chalk.cyan(address)}`);
    console.log(`   Private Key: ${chalk.red(privateKey)}`);
  } else {
    const { key } = await inquirer.prompt([
      {
        type: 'password',
        name: 'key',
        message: 'Enter private key:',
        mask: '*',
        validate: (input: string) => {
          if (!input.startsWith('0x') || input.length !== 66) {
            return 'Invalid private key format (should be 0x + 64 hex chars)';
          }
          return true;
        }
      }
    ]);
    privateKey = key;

    // Derive address from key
    const tempTreasury = new Treasury(privateKey);
    address = tempTreasury.getAddress()!;
    console.log(`\n   Derived address: ${chalk.cyan(address)}`);
  }

  // Save to keychain
  const spinner = ora('Saving treasury to keychain...').start();
  await treasury.saveToKeychain(privateKey);
  spinner.succeed('Treasury saved securely');

  // Update referral config
  const referralManager = new ReferralManager();
  referralManager.setTreasuryAddress(address);

  console.log('\n' + formatSuccess('✓ Treasury configured successfully!\n'));
  console.log(`   Address: ${chalk.cyan(address)}`);
  console.log(`\n   ${chalk.yellow('Next: Fund this address with USDC on Base network')}`);
  console.log(`   ${chalk.blue(Treasury.getAddressExplorerUrl(address))}\n`);
}

/**
 * Delete a referral code
 */
export async function referralDeleteCommand(code: string): Promise<void> {
  if (!code) {
    console.log(formatError('Please provide a code to delete'));
    process.exit(1);
  }

  const referralManager = new ReferralManager();
  const existingCode = referralManager.getCode(code);

  if (!existingCode) {
    console.log(formatError(`Code not found: ${code}`));
    process.exit(1);
  }

  console.log(chalk.bold('\n🗑️  Delete Referral Code\n'));
  console.log(`   Code:     ${chalk.cyan(existingCode.code)}`);
  console.log(`   Amount:   $${existingCode.amount} USDC`);
  console.log(`   Status:   ${existingCode.redeemedAt ? chalk.green('Redeemed') : chalk.yellow('Active')}`);

  const { confirm } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'confirm',
      message: 'Are you sure you want to delete this code?',
      default: false
    }
  ]);

  if (!confirm) {
    console.log(formatInfo('\nDeletion cancelled.\n'));
    return;
  }

  referralManager.deleteCode(code);
  console.log(formatSuccess(`\n✓ Code ${code} deleted.\n`));
}
