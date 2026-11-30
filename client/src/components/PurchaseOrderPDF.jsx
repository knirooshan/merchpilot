import React from "react";
import {
  Page,
  Text,
  View,
  Document,
  StyleSheet,
  Image,
} from "@react-pdf/renderer";
import {
  formatCurrency,
  getDocumentCurrencySettings,
} from "../utils/currency";
import { formatDate } from "../utils/date";
import { getDocumentColors } from "../utils/documentColors";

const styles = StyleSheet.create({
  page: {
    flexDirection: "column",
    backgroundColor: "#FFFFFF",
    padding: 36,
    fontFamily: "Helvetica",
    color: "#111827",
    fontSize: 9,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 8,
  },
  titleBlock: {
    flexDirection: "column",
  },
  titleText: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#1E3A8A",
    letterSpacing: 1.5,
  },
  poNoLabel: {
    fontSize: 9,
    color: "#6B7280",
    marginTop: 4,
  },
  poNoValue: {
    fontSize: 11,
    fontWeight: "bold",
    color: "#1E3A8A",
    marginTop: 2,
  },
  logo: {
    width: 100,
    height: 44,
    objectFit: "contain",
    marginTop: 4,
  },
  headerDivider: {
    height: 2,
    backgroundColor: "#1E3A8A",
    marginBottom: 18,
  },
  infoGrid: {
    flexDirection: "row",
    borderWidth: 0.5,
    borderColor: "#E5E7EB",
    borderRadius: 2,
    marginBottom: 16,
  },
  infoCol: {
    width: "50%",
    padding: 10,
    borderRightWidth: 0.5,
    borderRightColor: "#E5E7EB",
  },
  infoColRight: {
    width: "50%",
    padding: 10,
  },
  sectionLabel: {
    fontSize: 8,
    fontWeight: "bold",
    color: "#6B7280",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: "#E5E7EB",
    paddingBottom: 4,
  },
  infoText: {
    fontSize: 9,
    color: "#1F2937",
    lineHeight: 1.4,
  },
  infoTextBold: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#111827",
    marginBottom: 2,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 14,
    padding: 8,
    backgroundColor: "#F9FAFB",
    borderWidth: 0.5,
    borderColor: "#E5E7EB",
  },
  metaItem: {
    flexDirection: "column",
  },
  metaLabel: {
    fontSize: 7.5,
    color: "#6B7280",
    textTransform: "uppercase",
  },
  metaValue: {
    fontSize: 9,
    fontWeight: "bold",
    color: "#111827",
    marginTop: 2,
  },
  table: {
    marginBottom: 16,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#1E3A8A",
    color: "#FFFFFF",
    paddingVertical: 6,
    paddingHorizontal: 8,
    fontSize: 8,
    fontWeight: "bold",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#E5E7EB",
    paddingVertical: 7,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  tableRowAlt: {
    backgroundColor: "#F9FAFB",
  },
  colItem: { width: "40%" },
  colQty: { width: "12%", textAlign: "right" },
  colCost: { width: "16%", textAlign: "right" },
  colTax: { width: "12%", textAlign: "right" },
  colTotal: { width: "20%", textAlign: "right" },
  itemSub: {
    fontSize: 7.5,
    color: "#6B7280",
    marginTop: 2,
  },
  totalsContainer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: 18,
  },
  totalsBox: {
    width: "44%",
    borderWidth: 0.5,
    borderColor: "#E5E7EB",
    padding: 10,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
    fontSize: 9,
  },
  totalDivider: {
    height: 1,
    backgroundColor: "#E5E7EB",
    marginVertical: 5,
  },
  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 11,
    fontWeight: "bold",
    color: "#1E3A8A",
  },
  notesBox: {
    marginBottom: 14,
    padding: 8,
    backgroundColor: "#F9FAFB",
    borderLeftWidth: 2,
    borderLeftColor: "#1E3A8A",
  },
  notesTitle: {
    fontSize: 8,
    fontWeight: "bold",
    color: "#374151",
    marginBottom: 3,
    textTransform: "uppercase",
  },
  notesText: {
    fontSize: 8.5,
    color: "#4B5563",
    lineHeight: 1.4,
  },
  signatureRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 28,
  },
  signatureBox: {
    width: "40%",
    borderTopWidth: 0.75,
    borderTopColor: "#9CA3AF",
    paddingTop: 4,
    textAlign: "center",
    fontSize: 8,
    color: "#4B5563",
  },
});

const PurchaseOrderPDF = ({ purchaseOrder, settings }) => {
  const colors = getDocumentColors(settings);
  const primaryColor = colors.quotationPrimary || "#1E3A8A";
  const effectiveSettings = getDocumentCurrencySettings(purchaseOrder, settings);
  const vendor = purchaseOrder?.vendor || purchaseOrder?.vendorInfo || {};

  const addrParts = [
    settings?.address?.street,
    settings?.address?.city,
    settings?.address?.zip,
    settings?.address?.country,
  ].filter(Boolean);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.titleBlock}>
            <Text style={[styles.titleText, { color: primaryColor }]}>
              PURCHASE ORDER
            </Text>
            <Text style={styles.poNoLabel}>PO Number</Text>
            <Text style={[styles.poNoValue, { color: primaryColor }]}>
              {purchaseOrder?.poNumber || "-"}
            </Text>
          </View>
          {settings?.logo ? (
            <Image src={settings.logo} style={styles.logo} />
          ) : null}
        </View>

        <View
          style={[styles.headerDivider, { backgroundColor: primaryColor }]}
        />

        {/* Buyer (Our Store) & Vendor Info */}
        <View style={styles.infoGrid}>
          <View style={styles.infoCol}>
            <Text style={styles.sectionLabel}>Ordered By (Buyer)</Text>
            <Text style={styles.infoTextBold}>
              {settings?.storeName || "MerchPilot Store"}
            </Text>
            {addrParts.length > 0 && (
              <Text style={styles.infoText}>{addrParts.join(", ")}</Text>
            )}
            {settings?.contact?.phone && (
              <Text style={styles.infoText}>
                Tel: {settings.contact.phone}
              </Text>
            )}
            {settings?.contact?.email && (
              <Text style={styles.infoText}>
                Email: {settings.contact.email}
              </Text>
            )}
            {settings?.taxIdNo && (
              <Text style={styles.infoText}>Tax ID: {settings.taxIdNo}</Text>
            )}
          </View>

          <View style={styles.infoColRight}>
            <Text style={styles.sectionLabel}>Supplier / Vendor</Text>
            <Text style={styles.infoTextBold}>
              {vendor?.name || purchaseOrder?.vendorInfo?.name || "-"}
            </Text>
            {(vendor?.contactPerson ||
              purchaseOrder?.vendorInfo?.contactPerson) && (
              <Text style={styles.infoText}>
                Attn:{" "}
                {vendor?.contactPerson ||
                  purchaseOrder?.vendorInfo?.contactPerson}
              </Text>
            )}
            {(vendor?.address || purchaseOrder?.vendorInfo?.address) && (
              <Text style={styles.infoText}>
                {vendor?.address || purchaseOrder?.vendorInfo?.address}
              </Text>
            )}
            {(vendor?.phone || purchaseOrder?.vendorInfo?.phone) && (
              <Text style={styles.infoText}>
                Tel: {vendor?.phone || purchaseOrder?.vendorInfo?.phone}
              </Text>
            )}
            {(vendor?.email || purchaseOrder?.vendorInfo?.email) && (
              <Text style={styles.infoText}>
                Email: {vendor?.email || purchaseOrder?.vendorInfo?.email}
              </Text>
            )}
          </View>
        </View>

        {/* Meta strip */}
        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>PO Date</Text>
            <Text style={styles.metaValue}>
              {purchaseOrder?.poDate
                ? formatDate(purchaseOrder.poDate, settings)
                : "-"}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Expected Delivery</Text>
            <Text style={styles.metaValue}>
              {purchaseOrder?.expectedDate
                ? formatDate(purchaseOrder.expectedDate, settings)
                : "-"}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Reference</Text>
            <Text style={styles.metaValue}>
              {purchaseOrder?.reference || "-"}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Status</Text>
            <Text style={styles.metaValue}>
              {(purchaseOrder?.status || "draft")
                .replace("_", " ")
                .toUpperCase()}
            </Text>
          </View>
        </View>

        {/* Items Table */}
        <View style={styles.table}>
          <View
            style={[styles.tableHeader, { backgroundColor: primaryColor }]}
          >
            <Text style={styles.colItem}>Item / Description</Text>
            <Text style={styles.colQty}>Qty</Text>
            <Text style={styles.colCost}>Unit Cost</Text>
            <Text style={styles.colTax}>Tax</Text>
            <Text style={styles.colTotal}>Total</Text>
          </View>

          {(purchaseOrder?.items || []).map((item, idx) => (
            <View
              key={item._id || idx}
              style={[
                styles.tableRow,
                idx % 2 === 1 ? styles.tableRowAlt : null,
              ]}
            >
              <View style={styles.colItem}>
                <Text style={{ fontWeight: "bold" }}>{item.name}</Text>
                {(item.variantTitle || item.sku || item.description) && (
                  <Text style={styles.itemSub}>
                    {[
                      item.variantTitle,
                      item.sku ? `SKU: ${item.sku}` : "",
                      item.description,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                )}
              </View>
              <Text style={styles.colQty}>{item.orderedQty}</Text>
              <Text style={styles.colCost}>
                {formatCurrency(item.unitCost || 0, effectiveSettings)}
              </Text>
              <Text style={styles.colTax}>
                {formatCurrency(item.taxAmount || 0, effectiveSettings)}
              </Text>
              <Text style={[styles.colTotal, { fontWeight: "bold" }]}>
                {formatCurrency(item.total || 0, effectiveSettings)}
              </Text>
            </View>
          ))}
        </View>

        {/* Totals */}
        <View style={styles.totalsContainer}>
          <View style={styles.totalsBox}>
            <View style={styles.totalRow}>
              <Text>Subtotal</Text>
              <Text>
                {formatCurrency(purchaseOrder?.subtotal || 0, effectiveSettings)}
              </Text>
            </View>
            {(purchaseOrder?.tax || 0) > 0 && (
              <View style={styles.totalRow}>
                <Text>Tax</Text>
                <Text>
                  {formatCurrency(purchaseOrder.tax, effectiveSettings)}
                </Text>
              </View>
            )}
            {(purchaseOrder?.shippingCost || 0) > 0 && (
              <View style={styles.totalRow}>
                <Text>Shipping</Text>
                <Text>
                  {formatCurrency(purchaseOrder.shippingCost, effectiveSettings)}
                </Text>
              </View>
            )}
            {(purchaseOrder?.discount || 0) > 0 && (
              <View style={styles.totalRow}>
                <Text>Discount</Text>
                <Text>
                  -{formatCurrency(purchaseOrder.discount, effectiveSettings)}
                </Text>
              </View>
            )}
            <View style={styles.totalDivider} />
            <View style={[styles.grandTotalRow, { color: primaryColor }]}>
              <Text>Total</Text>
              <Text>
                {formatCurrency(purchaseOrder?.total || 0, effectiveSettings)}
              </Text>
            </View>
          </View>
        </View>

        {/* Notes & Terms */}
        {purchaseOrder?.notes && (
          <View style={[styles.notesBox, { borderLeftColor: primaryColor }]}>
            <Text style={styles.notesTitle}>Notes</Text>
            <Text style={styles.notesText}>{purchaseOrder.notes}</Text>
          </View>
        )}
        {purchaseOrder?.terms && (
          <View style={[styles.notesBox, { borderLeftColor: primaryColor }]}>
            <Text style={styles.notesTitle}>Terms & Conditions</Text>
            <Text style={styles.notesText}>{purchaseOrder.terms}</Text>
          </View>
        )}

        {/* Signatures */}
        <View style={styles.signatureRow}>
          <View style={styles.signatureBox}>
            <Text>Authorized Signature (Buyer)</Text>
          </View>
          <View style={styles.signatureBox}>
            <Text>Supplier Confirmation</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
};

export default PurchaseOrderPDF;
