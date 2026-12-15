import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { env } from '../src/config/env.js';
import { pool, withTransaction } from '../src/db/pool.js';
import {
  SEED_CATEGORIES,
  SEED_CHATBOT_LOGS,
  SEED_CUSTOMERS,
  SEED_PRODUCTS,
  SEED_TESTIMONIALS,
  STORAGE_PUBLIC_BASE,
  generateSyntheticOrders,
  shouldBlockProductionSeed,
  validateSeedAdminEnv,
} from './seedData.js';

async function runSeed() {
  if (shouldBlockProductionSeed(env.NODE_ENV, process.argv)) {
    console.error('Seed ditolak pada NODE_ENV=production. Jalankan dengan --force jika memang sengaja.');
    process.exitCode = 1;
    await pool.end();
    return;
  }

  const includeDemoData = process.argv.includes('--demo');
  const adminConfig = validateSeedAdminEnv(process.env);
  const summary = {
    mode: includeDemoData ? 'demo' : 'master',
    admin_created: 0,
    categories_created: 0,
    products_created: 0,
    customers_created: 0,
    orders_created: 0,
    orders_skipped: 0,
    testimonials_created: 0,
    chatbot_logs_created: 0,
  };

  await withTransaction(async (client) => {
    let adminId;
    const existingAdmin = await client.query('SELECT id FROM users WHERE lower(email) = $1', [
      adminConfig.email,
    ]);
    if (existingAdmin.rows.length > 0) {
      adminId = existingAdmin.rows[0].id;
    } else {
      const adminHash = await bcrypt.hash(adminConfig.password, env.BCRYPT_ROUNDS);
      const insertedAdmin = await client.query(
        `INSERT INTO users (name, email, password_hash, phone_wa, institution_name, avatar_url, role)
         VALUES ($1, $2, $3, $4, $5, $6, 'admin')
         RETURNING id`,
        [
          adminConfig.name,
          adminConfig.email,
          adminHash,
          env.OWNER_WHATSAPP_NUMBER || '081234567890',
          'Marching Pose',
          `${STORAGE_PUBLIC_BASE}/avatars/owner-marching-pose.jpg`,
        ]
      );
      adminId = insertedAdmin.rows[0].id;
      summary.admin_created += 1;
    }

    const categoryMap = new Map();
    for (const cat of SEED_CATEGORIES) {
      const ins = await client.query(
        `INSERT INTO categories (name, slug, description)
         VALUES ($1, $2, $3)
         ON CONFLICT (slug) DO NOTHING
         RETURNING id`,
        [cat.name, cat.slug, cat.description]
      );
      if (ins.rows.length > 0) {
        summary.categories_created += 1;
      }
    }
    const allCats = await client.query('SELECT id, name, slug FROM categories');
    for (const row of allCats.rows) {
      categoryMap.set(row.slug, row);
    }

    const productMap = new Map();
    for (const prod of SEED_PRODUCTS) {
      const cat = categoryMap.get(prod.category_slug);
      if (!cat) {
        continue;
      }
      const existingProd = await client.query(
        'SELECT id, image_url FROM products WHERE category_id = $1 AND name = $2',
        [cat.id, prod.name]
      );
      let productId;
      if (existingProd.rows.length > 0) {
        productId = existingProd.rows[0].id;
        if (!existingProd.rows[0].image_url && prod.image_url) {
          await client.query(
            'UPDATE products SET image_url = $1 WHERE id = $2 AND image_url IS NULL',
            [prod.image_url, productId]
          );
        }
      } else {
        const insProd = await client.query(
          `INSERT INTO products (
             category_id,
             name,
             description,
             base_price,
             default_material,
             default_size_info,
             image_url,
             is_available
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id`,
          [
            cat.id,
            prod.name,
            prod.description,
            prod.base_price,
            prod.default_material,
            prod.default_size_info,
            prod.image_url,
            prod.is_available,
          ]
        );
        productId = insProd.rows[0].id;
        summary.products_created += 1;
      }
      productMap.set(prod.name, { id: productId, category_name: cat.name });
    }

    if (includeDemoData) {
      const customerMap = new Map();
      const dummyHash = await bcrypt.hash('DummyPass123', env.BCRYPT_ROUNDS);
      for (const cust of SEED_CUSTOMERS) {
        const existingCust = await client.query(
          'SELECT id, province, avatar_url FROM users WHERE lower(email) = $1',
          [cust.email]
        );
        let customerId;
        if (existingCust.rows.length > 0) {
          customerId = existingCust.rows[0].id;
          if (!existingCust.rows[0].province && cust.province) {
            await client.query(
              'UPDATE users SET province = $1 WHERE id = $2 AND province IS NULL',
              [cust.province, customerId]
            );
          }
          if (!existingCust.rows[0].avatar_url && cust.avatar_url) {
            await client.query(
              'UPDATE users SET avatar_url = $1 WHERE id = $2 AND avatar_url IS NULL',
              [cust.avatar_url, customerId]
            );
          }
        } else {
          const insCust = await client.query(
            `INSERT INTO users (name, institution_name, email, password_hash, phone_wa, address, province, avatar_url, role)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'customer')
             RETURNING id`,
            [
              cust.name,
              cust.institution_name,
              cust.email,
              dummyHash,
              cust.phone_wa,
              cust.address,
              cust.province,
              cust.avatar_url,
            ]
          );
          customerId = insCust.rows[0].id;
          summary.customers_created += 1;
        }
        customerMap.set(cust.email, customerId);
      }

      const syntheticOrders = generateSyntheticOrders({ now: new Date() });
      for (const order of syntheticOrders) {
        const existingOrder = await client.query('SELECT id FROM orders WHERE order_code = $1', [
          order.order_code,
        ]);
        if (existingOrder.rows.length > 0) {
          summary.orders_skipped += 1;
          continue;
        }

        const customerId = customerMap.get(order.customer_email);
        const insOrder = await client.query(
          `INSERT INTO orders (
             order_code,
             customer_id,
             recipient_name,
             recipient_phone,
             shipping_address,
             shipping_province,
             payment_scheme,
             estimated_total,
             estimated_dp_amount,
             final_total,
             paid_amount,
             payment_status,
             order_status,
             wa_message_template,
             wa_redirected_at,
             admin_notes,
             confirmed_by_admin_id,
             completed_at,
             created_at,
             updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
           RETURNING id`,
          [
            order.order_code,
            customerId,
            order.recipient_name,
            order.recipient_phone,
            order.shipping_address,
            order.shipping_province,
            order.payment_scheme,
            order.estimated_total,
            order.estimated_dp_amount,
            order.final_total,
            order.paid_amount,
            order.payment_status,
            order.order_status,
            order.wa_message_template,
            order.wa_redirected_at,
            order.admin_notes,
            order.confirmed_by_admin ? adminId : null,
            order.completed_at,
            order.created_at,
            order.updated_at,
          ]
        );
        const orderId = insOrder.rows[0].id;

        for (const item of order.items) {
          const prodRef = productMap.get(item.product_name);
          await client.query(
            `INSERT INTO order_items (
               order_id,
               product_id,
               product_name_snapshot,
               category_name_snapshot,
               quantity,
               customer_notes,
               material_spec,
               size_spec,
               unit_price_snapshot,
               subtotal_snapshot,
               created_at
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              orderId,
              prodRef ? prodRef.id : null,
              item.product_name_snapshot,
              prodRef ? prodRef.category_name : item.category_name_snapshot,
              item.quantity,
              item.customer_notes,
              item.material_spec,
              item.size_spec,
              item.unit_price_snapshot,
              item.subtotal_snapshot,
              order.created_at,
            ]
          );
        }

        for (const payment of order.payments) {
          await client.query(
            `INSERT INTO payments (
               order_id,
               amount,
               payment_type,
               method,
               paid_at,
               note,
               recorded_by_admin_id,
               created_at
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              orderId,
              payment.amount,
              payment.payment_type,
              payment.method,
              payment.paid_at,
              payment.note,
              adminId,
              payment.paid_at,
            ]
          );
        }

        summary.orders_created += 1;
      }
    }

    for (const testi of SEED_TESTIMONIALS) {
      const existingTesti = await client.query(
        'SELECT id FROM testimonials WHERE author_name = $1 AND COALESCE(institution_name, $2) = COALESCE($3, $2)',
        [testi.author_name, '', testi.institution_name]
      );
      if (existingTesti.rows.length > 0) {
        continue;
      }

      await client.query(
        `INSERT INTO testimonials (
           author_name,
           author_role,
           institution_name,
           rating,
           content,
           image_url,
           event_date,
           is_published
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          testi.author_name,
          testi.author_role,
          testi.institution_name,
          testi.rating,
          testi.content,
          testi.image_url,
          testi.event_date,
          testi.is_published,
        ]
      );
      summary.testimonials_created += 1;
    }

    if (includeDemoData) {
      for (const log of SEED_CHATBOT_LOGS) {
        const existingLog = await client.query(
          'SELECT id FROM chatbot_logs WHERE session_id = $1 AND user_message = $2',
          [log.session_id, log.user_message]
        );
        if (existingLog.rows.length > 0) {
          continue;
        }

        const logUserId = log.actor_role === 'admin' ? adminId : null;
        await client.query(
          `INSERT INTO chatbot_logs (
             session_id,
             user_id,
             actor_role,
             user_message,
             bot_reply,
             topic_category,
             intent,
             intent_confidence,
             route,
             handoff,
             fallback,
             sources,
             status,
             error_code,
             latency_ms
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14, $15)`,
          [
            log.session_id,
            logUserId,
            log.actor_role,
            log.user_message,
            log.bot_reply,
            log.topic_category,
            log.intent,
            log.intent_confidence,
            log.route,
            log.handoff,
            log.fallback,
            JSON.stringify(log.sources || []),
            log.status,
            log.error_code,
            log.latency_ms,
          ]
        );
        summary.chatbot_logs_created += 1;
      }
    }
  });

  console.log('Seed selesai:', JSON.stringify(summary));
  await pool.end();
}

runSeed().catch(async (err) => {
  console.error('Seed gagal:', err.message);
  await pool.end();
  process.exit(1);
});
